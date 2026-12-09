/*
  Reloj de aros huecos: ESP32 mini + motor a pasos 28BYJ-48 (con driver ULN2003).

  Un solo motor mueve el aro del minutero; el tren de engranes de la base mueve el aro del horario a 1/12.
  Por eso el firmware solo calcula cuántos pasos debe avanzar el aro del minutero para la hora actual.

  Qué hace:
   1. Se conecta al WiFi y toma la hora por internet (NTP).
   2. Busca el cero con dos sensores de efecto Hall (uno en cada aro, con un imán). El minutero marca el
      "minuto 0" y el horario marca las 12. Si ya hay una posición guardada, la usa y solo la corrige
      cuando el imán del minutero pasa frente al sensor (una vez por hora).
   3. Avanza el aro en tandas cortas para que las bobinas descansen entre una y otra.

  Antes de usarlo revisa la sección "CONFIGURACIÓN": red, pines, sentido del motor y calibración.
  Comandos por el puerto serie (115200): h = buscar el cero otra vez, p = estado, + / - = ajuste fino de 10 pasos.
*/
#include <WiFi.h>
#include <Preferences.h>
#include <time.h>

// ---------------------------------------------------------------- CONFIGURACIÓN ----
const char* WIFI_SSID = "TU_RED";
const char* WIFI_CLAVE = "TU_CLAVE";
const char* ZONA_HORARIA = "CST6";        // México centro, sin horario de verano. Otra zona: https://github.com/nayarsystems/posix_tz_db
const char* SERVIDOR_NTP_1 = "pool.ntp.org";
const char* SERVIDOR_NTP_2 = "time.google.com";

// Pines. Cambia estos si tu placa usa otros. Valores para un ESP32-C3 mini ("SuperMini") y para un ESP32 clásico.
#if CONFIG_IDF_TARGET_ESP32C3
const int PIN_IN1 = 0, PIN_IN2 = 1, PIN_IN3 = 3, PIN_IN4 = 4;   // ULN2003 IN1..IN4
const int PIN_HALL_MIN = 5;                                      // sensor del aro del minutero (activo en bajo)
const int PIN_HALL_HORA = 6;                                     // sensor del aro del horario (activo en bajo)
const int PIN_BOTON = 7;                                         // botón opcional a GND: buscar el cero
#else
const int PIN_IN1 = 16, PIN_IN2 = 17, PIN_IN3 = 18, PIN_IN4 = 19;
const int PIN_HALL_MIN = 25;
const int PIN_HALL_HORA = 26;
const int PIN_BOTON = 27;
#endif

// Mecánica. El 28BYJ-48 real tiene 63,68395:1 de reducción (no 64:1) y 64 medios pasos por vuelta del rotor.
const double MEDIOS_PASOS_VUELTA_MOTOR = 4075.7728;   // medios pasos por vuelta del eje de salida
const double DIENTES_ARO = 104.0;                      // dientes de cada aro
const double DIENTES_PINON = 12.0;                     // dientes del piñón del motor
const double PASOS_POR_VUELTA_ARO = MEDIOS_PASOS_VUELTA_MOTOR * DIENTES_ARO / DIENTES_PINON;   // ≈ 35 323 (una vuelta = 1 hora)
const double PASOS_CICLO_12H = PASOS_POR_VUELTA_ARO * 12.0;

// +1 o -1: hacia dónde hay que girar las fases del motor para que el aro avance en sentido horario.
// Si el reloj corre al revés, cambia el signo.
const int SENTIDO_MOTOR = +1;

const unsigned long PERIODO_RAPIDO_US = 2500;    // 400 pasos por segundo al buscar el cero o ponerse al día
const unsigned long PERIODO_NORMAL_US = 3500;    // 285 pasos por segundo en las tandas normales
const unsigned long INTERVALO_TANDA_S = 6;       // cada cuántos segundos se mueve el aro (≈ 59 pasos por tanda)

// Calibración (se ajusta una vez con el reloj armado).
long AJUSTE_CERO_PASOS = 0;                      // pasos de más o de menos entre el centro del sensor y la hora exacta
const long TOLERANCIA_CORRECCION = 500;          // una corrección de más de esto se ignora (probable falso disparo)

// ----------------------------------------------------------------------------------
Preferences memoria;
double posicion = 0;                             // pasos del aro del minutero desde las 12:00 (ciclo de 12 horas)
double objetivo = 0;
uint8_t fase = 0;
bool calibrado = false;
bool sensorMinAntes = false;
double inicioZona = 0;
unsigned long ultimaTanda = 0;
unsigned long ultimoGuardado = 0;

const uint8_t SECUENCIA[8][4] = {
  {1, 0, 0, 0}, {1, 1, 0, 0}, {0, 1, 0, 0}, {0, 1, 1, 0},
  {0, 0, 1, 0}, {0, 0, 1, 1}, {0, 0, 0, 1}, {1, 0, 0, 1}
};

inline bool sensorMin() { return digitalRead(PIN_HALL_MIN) == LOW; }
inline bool sensorHora() { return digitalRead(PIN_HALL_HORA) == LOW; }

void escribeFase() {
  digitalWrite(PIN_IN1, SECUENCIA[fase][0]);
  digitalWrite(PIN_IN2, SECUENCIA[fase][1]);
  digitalWrite(PIN_IN3, SECUENCIA[fase][2]);
  digitalWrite(PIN_IN4, SECUENCIA[fase][3]);
}

void apagaBobinas() {
  digitalWrite(PIN_IN1, LOW); digitalWrite(PIN_IN2, LOW);
  digitalWrite(PIN_IN3, LOW); digitalWrite(PIN_IN4, LOW);
}

// Un medio paso. dir = +1 avanza el aro en sentido horario, -1 retrocede.
void paso(int dir, unsigned long periodoUs) {
  fase = (fase + 8 + dir * SENTIDO_MOTOR) & 7;
  escribeFase();
  posicion += dir;
  delayMicroseconds(periodoUs);
}

void guardaPosicion() {
  memoria.putDouble("pos", posicion);
  memoria.putLong("ajuste", AJUSTE_CERO_PASOS);
  memoria.putBool("cal", calibrado);
  ultimoGuardado = millis();
}

// Segundos transcurridos desde las 12:00:00 en el ciclo de 12 horas.
double segundosCiclo(const struct tm& t) {
  return (t.tm_hour % 12) * 3600.0 + t.tm_min * 60.0 + t.tm_sec;
}

double pasosParaSegundos(double seg) {
  return seg / 3600.0 * PASOS_POR_VUELTA_ARO;
}

// Busca el cero con los sensores. Devuelve true si lo encontró.
bool buscaCero() {
  Serial.println("Buscando el cero del minutero...");
  const long limite = (long)(PASOS_POR_VUELTA_ARO * 1.3);
  long n = 0;
  while (sensorMin() && n < 3000) { paso(+1, PERIODO_RAPIDO_US); n++; }          // salir de la zona del imán
  n = 0;
  while (!sensorMin() && n < limite) { paso(+1, PERIODO_RAPIDO_US); if ((++n & 255) == 0) yield(); }
  if (!sensorMin()) { Serial.println("No encontré el imán del minutero. Revisa sensor, imán y conexión."); apagaBobinas(); return false; }
  long ancho = 0;
  while (sensorMin() && ancho < 6000) { paso(+1, PERIODO_RAPIDO_US); ancho++; }
  for (long i = 0; i < ancho / 2; i++) paso(-1, PERIODO_RAPIDO_US);              // al centro de la zona
  posicion = 0;
  Serial.printf("Cero del minutero: la zona del sensor mide %ld pasos.\n", ancho);

  // El horario: cada vuelta completa del aro del minutero es una hora; buscamos la vuelta en que marca las 12.
  for (int hora = 0; hora < 12; hora++) {
    if (sensorHora()) {
      posicion = 0;
      Serial.printf("Horario encontrado después de %d vueltas.\n", hora);
      calibrado = true;
      for (long i = 0; i < AJUSTE_CERO_PASOS; i++) paso(+1, PERIODO_RAPIDO_US);
      for (long i = 0; i > AJUSTE_CERO_PASOS; i--) paso(-1, PERIODO_RAPIDO_US);
      posicion = 0;
      apagaBobinas();
      return true;
    }
    const long vuelta = (long)(PASOS_POR_VUELTA_ARO + 0.5);
    for (long i = 0; i < vuelta; i++) { paso(+1, PERIODO_RAPIDO_US); if ((i & 255) == 0) yield(); }
    // volver a centrar en el cero del minutero (la vuelta puede acumular unos pasos de error)
    long k = 0;
    while (sensorMin() && k < 6000) { paso(-1, PERIODO_RAPIDO_US); k++; }
    k = 0;
    while (!sensorMin() && k < 6000) { paso(+1, PERIODO_RAPIDO_US); k++; }
    long a = 0;
    while (sensorMin() && a < 6000) { paso(+1, PERIODO_RAPIDO_US); a++; }
    for (long i = 0; i < a / 2; i++) paso(-1, PERIODO_RAPIDO_US);
    posicion = 0;
  }
  Serial.println("No encontré el imán del horario. Revisa su sensor y su imán.");
  apagaBobinas();
  return false;
}

// Mueve el aro hacia "objetivo" (en pasos del ciclo de 12 h) por el camino más corto.
void mueveAObjetivo(unsigned long periodoUs) {
  double dif = objetivo - posicion;
  // elegir el camino más corto dentro del ciclo
  while (dif > PASOS_CICLO_12H / 2) dif -= PASOS_CICLO_12H;
  while (dif < -PASOS_CICLO_12H / 2) dif += PASOS_CICLO_12H;
  long n = (long)(dif >= 0 ? dif + 0.5 : dif - 0.5);
  int dir = n >= 0 ? +1 : -1;
  if (n < 0) n = -n;
  for (long i = 0; i < n; i++) {
    paso(dir, periodoUs);
    vigilaSensorMinutero();
    if ((i & 255) == 0) yield();
  }
  if (posicion >= PASOS_CICLO_12H) posicion -= PASOS_CICLO_12H;
  if (posicion < 0) posicion += PASOS_CICLO_12H;
  apagaBobinas();
}

// Cuando el imán del minutero pasa frente al sensor se corrige la posición (una vez por hora).
void vigilaSensorMinutero() {
  bool ahora = sensorMin();
  if (ahora && !sensorMinAntes) inicioZona = posicion;
  if (!ahora && sensorMinAntes) {
    double centro = (inicioZona + posicion) / 2.0;
    double esperado = round(centro / PASOS_POR_VUELTA_ARO) * PASOS_POR_VUELTA_ARO + AJUSTE_CERO_PASOS;
    double error = centro - esperado;
    if (fabs(error) <= TOLERANCIA_CORRECCION) {
      posicion -= error;
      objetivo -= error;
      Serial.printf("Corrección del cero: %.0f pasos\n", error);
    }
  }
  sensorMinAntes = ahora;
}

bool tomaHora(struct tm& t) {
  return getLocalTime(&t, 2000);
}

void conectaWiFi() {
  WiFi.mode(WIFI_STA);
  WiFi.begin(WIFI_SSID, WIFI_CLAVE);
  Serial.print("Conectando al WiFi");
  for (int i = 0; i < 40 && WiFi.status() != WL_CONNECTED; i++) { delay(500); Serial.print("."); }
  Serial.println(WiFi.status() == WL_CONNECTED ? " listo" : " sin conexión");
  configTzTime(ZONA_HORARIA, SERVIDOR_NTP_1, SERVIDOR_NTP_2);
}

void imprimeEstado() {
  struct tm t;
  if (tomaHora(t)) Serial.printf("Hora %02d:%02d:%02d | ", t.tm_hour, t.tm_min, t.tm_sec);
  Serial.printf("posición %.0f de %.0f pasos | calibrado: %s | ajuste del cero: %ld\n", posicion, PASOS_CICLO_12H, calibrado ? "sí" : "no", AJUSTE_CERO_PASOS);
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_IN1, OUTPUT); pinMode(PIN_IN2, OUTPUT); pinMode(PIN_IN3, OUTPUT); pinMode(PIN_IN4, OUTPUT);
  pinMode(PIN_HALL_MIN, INPUT_PULLUP);
  pinMode(PIN_HALL_HORA, INPUT_PULLUP);
  pinMode(PIN_BOTON, INPUT_PULLUP);
  apagaBobinas();

  memoria.begin("reloj", false);
  AJUSTE_CERO_PASOS = memoria.getLong("ajuste", 0);
  calibrado = memoria.getBool("cal", false);
  posicion = memoria.getDouble("pos", 0);

  conectaWiFi();
  struct tm t;
  for (int i = 0; i < 20 && !tomaHora(t); i++) delay(500);

  if (!calibrado || digitalRead(PIN_BOTON) == LOW) {
    if (buscaCero()) guardaPosicion();
  } else {
    Serial.println("Uso la posición guardada; el sensor del minutero la corregirá cada hora.");
  }
  sensorMinAntes = sensorMin();
  imprimeEstado();
}

void loop() {
  // comandos por el puerto serie
  while (Serial.available()) {
    char c = Serial.read();
    if (c == 'h') { calibrado = false; if (buscaCero()) guardaPosicion(); }
    else if (c == 'p') imprimeEstado();
    else if (c == '+' || c == '-') {
      int dir = c == '+' ? +1 : -1;
      AJUSTE_CERO_PASOS += dir * 10;
      for (int i = 0; i < 10; i++) paso(dir, PERIODO_RAPIDO_US);
      apagaBobinas();
      guardaPosicion();
      Serial.printf("Ajuste del cero: %ld pasos\n", AJUSTE_CERO_PASOS);
    }
  }

  if (millis() - ultimaTanda >= INTERVALO_TANDA_S * 1000UL) {
    ultimaTanda = millis();
    struct tm t;
    if (calibrado && tomaHora(t)) {
      objetivo = pasosParaSegundos(segundosCiclo(t));
      double dif = fabs(objetivo - posicion);
      mueveAObjetivo(dif > 400 ? PERIODO_RAPIDO_US : PERIODO_NORMAL_US);
    }
  }
  vigilaSensorMinutero();

  if (calibrado && millis() - ultimoGuardado > 60000UL) guardaPosicion();
  delay(20);
}
