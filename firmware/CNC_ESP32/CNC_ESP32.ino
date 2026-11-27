
#include <WiFi.h>
#include <WebServer.h>
#include <WebSocketsServer.h>

#include <AccelStepper.h>
#include <ESP32Servo.h>
#include <ArduinoJson.h>

// ==========================================
// CONFIGURACION WIFI
// ==========================================

const char* AP_SSID = "CNC-ESP32";
const char* AP_PASSWORD = "cnc2026wifi";

IPAddress localIP(192, 168, 4, 1);
IPAddress gateway(192, 168, 4, 1);
IPAddress subnet(255, 255, 255, 0);

// ==========================================
// MOTOR X - PRIMER ULN2003
// ==========================================

#define X_IN1 25
#define X_IN2 26
#define X_IN3 27
#define X_IN4 33

// ==========================================
// MOTOR Y - SEGUNDO ULN2003
// ==========================================

#define Y_IN1 18
#define Y_IN2 19
#define Y_IN3 21
#define Y_IN4 22

// ==========================================
// SERVOMOTOR Z - SG90
// ==========================================

#define SERVO_PIN 23

// ==========================================
// CONFIGURACION DE MOTORES
// ==========================================

// Conservamos el orden de pines del programa probado.

AccelStepper motorX(
  AccelStepper::HALF4WIRE,
  X_IN1, X_IN3, X_IN2, X_IN4);

AccelStepper motorY(
  AccelStepper::HALF4WIRE,
  Y_IN1, Y_IN3, Y_IN2, Y_IN4);

Servo servoZ;

// ==========================================
// CONFIGURACION DE MOVIMIENTO
// ==========================================

// Limites iniciales de seguridad para comandos individuales.

const long MAX_STEPS_PER_COMMAND = 512;

const float MIN_SPEED = 20.0;
const float MAX_SPEED = 300.0;

const float MOTOR_ACCELERATION = 500.0;

// const float MIN_SPEED = 20.0;
// const float MAX_SPEED = 200.0;

// const float MOTOR_ACCELERATION = 300.0;

// ==========================================
// POSICIONES DEL SERVO
// ==========================================

// Valores iniciales basados en tu anterior prueba.
// Debemos comprobar fisicamente cual corresponde
// a levantar y bajar el lapiz.

const int SERVO_CENTER = 90;

const int PEN_UP_ANGLE = 75;
const int PEN_DOWN_ANGLE = 105;

// ==========================================
// SERVIDORES
// ==========================================

WebServer httpServer(80);

WebSocketsServer webSocket(81);

// ==========================================
// ESTADOS DE MOVIMIENTO
// ==========================================

bool xMotionPending = false;
bool yMotionPending = false;

uint8_t xMotionClient = 0;
uint8_t yMotionClient = 0;

// Estado de parada controlada.

bool stopPending = false;

// Limite de tamano para mensajes entrantes.

const size_t MAX_MESSAGE_LENGTH = 256;

// ==========================================
// FUNCIONES AUXILIARES JSON
// ==========================================

void sendJson(uint8_t clientNumber, JsonDocument& document) {

  String response;

  serializeJson(document, response);

  webSocket.sendTXT(clientNumber, response);
}

// ==========================================
// RESPUESTA ACK
// ==========================================

void sendAck(
  uint8_t clientNumber,
  const char* command,
  const char* status) {

  JsonDocument response;

  response["type"] = "ACK";
  response["command"] = command;
  response["status"] = status;

  sendJson(clientNumber, response);
}

// ==========================================
// RESPUESTA ERROR
// ==========================================

void sendError(
  uint8_t clientNumber,
  const char* message) {

  JsonDocument response;

  response["type"] = "ERROR";
  response["message"] = message;

  sendJson(clientNumber, response);
}

// ==========================================
// NOTIFICACION DE MOVIMIENTO FINALIZADO
// ==========================================

void sendMotionCompleted(
  const char* axis,
  long position) {

  JsonDocument response;

  response["type"] = "MOTION_COMPLETED";
  response["axis"] = axis;
  response["position"] = position;

  String message;

  serializeJson(response, message);

  webSocket.broadcastTXT(message);
}

// ==========================================
// NOTIFICACION DE POSICION
// ==========================================

void sendStopped() {

  JsonDocument response;

  response["type"] = "STOPPED";

  response["positionX"] = motorX.currentPosition();
  response["positionY"] = motorY.currentPosition();

  String message;

  serializeJson(response, message);

  webSocket.broadcastTXT(message);
}

// ==========================================
// CONTROL DEL MOVIMIENTO
// ==========================================

void processMotionEvents() {

  // ----------------------------------------
  // MOVIMIENTO FINALIZADO - EJE X
  // ----------------------------------------

  if (
    xMotionPending && !motorX.isRunning() && !stopPending) {

    xMotionPending = false;

    long position = motorX.currentPosition();

    Serial.print("[MOTOR X] Movimiento finalizado. Posicion: ");
    Serial.println(position);

    sendMotionCompleted("X", position);
  }

  // ----------------------------------------
  // MOVIMIENTO FINALIZADO - EJE Y
  // ----------------------------------------

  if (
    yMotionPending && !motorY.isRunning() && !stopPending) {

    yMotionPending = false;

    long position = motorY.currentPosition();

    Serial.print("[MOTOR Y] Movimiento finalizado. Posicion: ");
    Serial.println(position);

    sendMotionCompleted("Y", position);
  }

  // ----------------------------------------
  // FINALIZACION DE PARADA CONTROLADA
  // ----------------------------------------

  if (
    stopPending && !motorX.isRunning() && !motorY.isRunning()) {

    stopPending = false;

    Serial.println("[STOP] Ambos motores detenidos");

    sendStopped();
  }
}

// ==========================================
// MOVIMIENTO RELATIVO DE UN EJE
// ==========================================

void handleMoveRelative(
  uint8_t clientNumber,
  JsonDocument& command) {

  // No aceptar movimientos durante una parada.

  if (stopPending) {

    sendError(
      clientNumber,
      "STOP_IN_PROGRESS");

    return;
  }

  const char* axis = command["axis"] | "";

  long steps = command["steps"] | 0L;

  float requestedSpeed = command["speed"] | 100.0f;

  // Validar eje.

  bool isX = strcmp(axis, "X") == 0;
  bool isY = strcmp(axis, "Y") == 0;

  if (!isX && !isY) {

    sendError(
      clientNumber,
      "INVALID_AXIS");

    return;
  }

  // Validar cantidad de pasos.

  if (
    steps == 0 || steps < -MAX_STEPS_PER_COMMAND || steps > MAX_STEPS_PER_COMMAND) {

    sendError(
      clientNumber,
      "INVALID_STEP_COUNT");

    return;
  }

  // Validar velocidad.

  if (
    requestedSpeed < MIN_SPEED || requestedSpeed > MAX_SPEED) {

    sendError(
      clientNumber,
      "INVALID_SPEED");

    return;
  }

  // ----------------------------------------
  // MOVIMIENTO MOTOR X
  // ----------------------------------------

  if (isX) {

    if (motorX.isRunning()) {

      sendError(
        clientNumber,
        "MOTOR_X_BUSY");

      return;
    }

    motorX.setMaxSpeed(requestedSpeed);

    motorX.setAcceleration(MOTOR_ACCELERATION);

    // Movimiento relativo desde la posicion actual.

    motorX.move(steps);

    xMotionClient = clientNumber;

    xMotionPending = true;

    Serial.print("[MOTOR X] Pasos solicitados: ");
    Serial.println(steps);

    Serial.print("[MOTOR X] Velocidad: ");
    Serial.println(requestedSpeed);
  }

  // ----------------------------------------
  // MOVIMIENTO MOTOR Y
  // ----------------------------------------

  if (isY) {

    if (motorY.isRunning()) {

      sendError(
        clientNumber,
        "MOTOR_Y_BUSY");

      return;
    }

    motorY.setMaxSpeed(requestedSpeed);

    motorY.setAcceleration(MOTOR_ACCELERATION);

    motorY.move(steps);

    yMotionClient = clientNumber;

    yMotionPending = true;

    Serial.print("[MOTOR Y] Pasos solicitados: ");
    Serial.println(steps);

    Serial.print("[MOTOR Y] Velocidad: ");
    Serial.println(requestedSpeed);
  }

  sendAck(
    clientNumber,
    "MOVE_RELATIVE",
    "ACCEPTED");
}

// ==========================================
// CONTROL DEL SERVO
// ==========================================

void handlePen(
  uint8_t clientNumber,
  JsonDocument& command) {

  const char* position = command["position"] | "";

  if (strcmp(position, "UP") == 0) {

    servoZ.write(PEN_UP_ANGLE);

    Serial.println("[SERVO Z] LAPIZ ARRIBA");

  }

  else if (strcmp(position, "DOWN") == 0) {

    servoZ.write(PEN_DOWN_ANGLE);

    Serial.println("[SERVO Z] LAPIZ ABAJO");

  }

  else {

    sendError(
      clientNumber,
      "INVALID_PEN_POSITION");

    return;
  }

  sendAck(
    clientNumber,
    "PEN",
    "ACCEPTED");
}

// ==========================================
// STOP - DETENCION CONTROLADA
// ==========================================

void handleStop(uint8_t clientNumber) {

  bool wasMoving =
    motorX.isRunning() || motorY.isRunning();

  // Solicitamos desaceleracion de ambos motores.

  if (motorX.isRunning()) {
    motorX.stop();
  }

  if (motorY.isRunning()) {
    motorY.stop();
  }

  // Cancelamos las notificaciones de
  // finalizacion normal de movimientos.

  xMotionPending = false;
  yMotionPending = false;

  sendAck(
    clientNumber,
    "STOP",
    "ACCEPTED");

  if (wasMoving) {

    stopPending = true;

    Serial.println("[STOP] Solicitando detencion...");

  }

  else {

    stopPending = false;

    sendStopped();
  }
}

// ==========================================
// PROCESAMIENTO DE COMANDOS
// ==========================================

void handleCommand(
  uint8_t clientNumber,
  uint8_t* payload,
  size_t length) {

  // ----------------------------------------
  // COMPATIBILIDAD CON PING ANTERIOR
  // ----------------------------------------

  if (
    length == 4 && memcmp(payload, "PING", 4) == 0) {

    webSocket.sendTXT(
      clientNumber,
      "{\"type\":\"PONG\",\"device\":\"CNC-ESP32\"}");

    Serial.println("[WEBSOCKET] PING recibido");

    return;
  }

  // ----------------------------------------
  // VALIDAR TAMANO
  // ----------------------------------------

  if (
    length == 0 || length > MAX_MESSAGE_LENGTH) {

    sendError(
      clientNumber,
      "INVALID_MESSAGE_LENGTH");

    return;
  }

  // ----------------------------------------
  // INTERPRETAR JSON
  // ----------------------------------------

  JsonDocument command;

  DeserializationError error =
    deserializeJson(command, payload, length);

  if (error) {

    Serial.print("[JSON] Error: ");
    Serial.println(error.c_str());

    sendError(
      clientNumber,
      "INVALID_JSON");

    return;
  }

  const char* type = command["type"] | "";

  Serial.print("[COMMAND] ");
  Serial.println(type);

  // ----------------------------------------
  // IDENTIFICAR COMANDO
  // ----------------------------------------

  if (strcmp(type, "MOVE_RELATIVE") == 0) {

    handleMoveRelative(
      clientNumber,
      command);

  }

  else if (strcmp(type, "PEN") == 0) {

    handlePen(
      clientNumber,
      command);

  }

  else if (strcmp(type, "STOP") == 0) {

    handleStop(clientNumber);

  }

  else {

    sendError(
      clientNumber,
      "UNKNOWN_COMMAND");
  }
}

// ==========================================
// EVENTOS WEBSOCKET
// ==========================================

void webSocketEvent(
  uint8_t clientNumber,
  WStype_t type,
  uint8_t* payload,
  size_t length) {

  switch (type) {

      // ----------------------------------------
      // CLIENTE CONECTADO
      // ----------------------------------------

    case WStype_CONNECTED:
      {

        IPAddress clientIP =
          webSocket.remoteIP(clientNumber);

        Serial.println();
        Serial.println("[WEBSOCKET] Cliente conectado");

        Serial.print("IP: ");
        Serial.println(clientIP);

        JsonDocument response;

        response["type"] = "WELCOME";
        response["device"] = "CNC-ESP32";
        response["status"] = "READY";

        sendJson(clientNumber, response);

        break;
      }

      // ----------------------------------------
      // CLIENTE DESCONECTADO
      // ----------------------------------------

    case WStype_DISCONNECTED:
      {

        Serial.println("[WEBSOCKET] Cliente desconectado");

        break;
      }

      // ----------------------------------------
      // MENSAJE RECIBIDO
      // ----------------------------------------

    case WStype_TEXT:
      {

        handleCommand(
          clientNumber,
          payload,
          length);

        break;
      }

    default:
      break;
  }
}

// ==========================================
// SERVIDOR HTTP
// ==========================================

void handleRoot() {

  httpServer.send(
    200,
    "text/plain",
    "CNC ESP32 ONLINE - HTTP SERVER READY");
}

// ==========================================
// CONSULTAR ESTADO DE LA CNC
// ==========================================

void handleStatus() {

  httpServer.sendHeader(
    "Access-Control-Allow-Origin",
    "*");

  String json = "{";

  json += "\"device\":\"CNC-ESP32\",";
  json += "\"mode\":\"ACCESS_POINT\",";
  json += "\"ip\":\"" + WiFi.softAPIP().toString() + "\",";
  json += "\"connectedClients\":" + String(WiFi.softAPgetStationNum()) + ",";
  json += "\"http\":\"ONLINE\",";
  json += "\"websocket\":\"ONLINE\",";

  json += "\"positionX\":" + String(motorX.currentPosition()) + ",";
  json += "\"positionY\":" + String(motorY.currentPosition()) + ",";

  json += "\"movingX\":" + String(motorX.isRunning() ? "true" : "false") + ",";
  json += "\"movingY\":" + String(motorY.isRunning() ? "true" : "false");

  json += "}";

  httpServer.send(
    200,
    "application/json",
    json);
}

// ==========================================
// CORS
// ==========================================

void handleCorsPreflight() {

  httpServer.sendHeader(
    "Access-Control-Allow-Origin",
    "*");

  httpServer.sendHeader(
    "Access-Control-Allow-Methods",
    "GET, OPTIONS");

  httpServer.sendHeader(
    "Access-Control-Allow-Headers",
    "Content-Type");

  httpServer.send(204);
}

// ==========================================
// SETUP
// ==========================================

void setup() {

  Serial.begin(115200);

  delay(1000);

  Serial.println();
  Serial.println("================================");
  Serial.println("       CNC CASERA - ESP32");
  Serial.println("================================");

  // ========================================
  // CONFIGURACION MOTOR X
  // ========================================

  motorX.setMaxSpeed(MAX_SPEED);

  motorX.setAcceleration(MOTOR_ACCELERATION);

  motorX.setCurrentPosition(0);

  motorX.enableOutputs();

  // ========================================
  // CONFIGURACION MOTOR Y
  // ========================================

  motorY.setMaxSpeed(MAX_SPEED);

  motorY.setAcceleration(MOTOR_ACCELERATION);

  motorY.setCurrentPosition(0);

  motorY.enableOutputs();

  Serial.println("[MOTORES] X e Y preparados");

  // ========================================
  // CONFIGURACION SERVO Z
  // ========================================

  servoZ.setPeriodHertz(50);

  servoZ.attach(SERVO_PIN, 1000, 2000);

  servoZ.write(SERVO_CENTER);

  Serial.println("[SERVO] Preparado");

  // ========================================
  // CONFIGURACION WIFI
  // ========================================

  WiFi.mode(WIFI_AP);

  WiFi.softAPConfig(
    localIP,
    gateway,
    subnet);

  if (!WiFi.softAP(AP_SSID, AP_PASSWORD)) {

    Serial.println("[ERROR] No se pudo crear la red WiFi");

    while (true) {
      delay(1000);
    }
  }

  Serial.println("[WIFI] Red creada");

  Serial.print("[WIFI] SSID: ");
  Serial.println(AP_SSID);

  Serial.print("[WIFI] IP: ");
  Serial.println(WiFi.softAPIP());

  // ========================================
  // CONFIGURACION HTTP
  // ========================================

  httpServer.on(
    "/",
    HTTP_GET,
    handleRoot);

  httpServer.on(
    "/api/status",
    HTTP_GET,
    handleStatus);

  httpServer.on(
    "/api/status",
    HTTP_OPTIONS,
    handleCorsPreflight);

  httpServer.onNotFound([]() {
    httpServer.send(
      404,
      "text/plain",
      "Endpoint not found");
  });

  httpServer.begin();

  Serial.println("[HTTP] Servidor iniciado");

  // ========================================
  // CONFIGURACION WEBSOCKET
  // ========================================

  webSocket.onEvent(webSocketEvent);

  webSocket.begin();

  Serial.println("[WEBSOCKET] Servidor iniciado");

  // ========================================
  // SISTEMA PREPARADO
  // ========================================

  Serial.println();
  Serial.println("================================");
  Serial.println("       CNC LISTA PARA USAR");
  Serial.println("================================");

  Serial.println("Esperando comandos desde React...");
}

// ==========================================
// LOOP PRINCIPAL
// ==========================================

void loop() {

  // Ejecutar los motores continuamente.
  // No utilizar runToPosition() aqui.

  motorX.run();

  motorY.run();

  // Atender comunicaciones.

  webSocket.loop();

  httpServer.handleClient();

  // Comprobar finalizacion de movimientos.

  processMotionEvents();
}
