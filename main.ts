#include < Arduino.h >
#include < Robobloq.h >

// ============================================================================
// НАСТРОЙКИ ПОРТОВ И КОНСТАНТЫ
// ============================================================================
const int LINE_SENSOR_PORT = 1;  // Датчик линии на "пузе"
const int ULTRA_SENSOR_PORT = 2;  // Ультразвуковые "глаза" спереди

// Тюнинг скоростей под моторы и высокий центр тяжести Robobloq Qoopers
const int SPEED_SEARCH_MAX = 60;  // Скорость при поиске по дуге
const int SPEED_ATTACK_MAX = 100; // Максимальный таран (100% мощности)
const int SPEED_ESCAPE = 100; // Скорость экстренного спасения от обрыва

// Дистанции обнаружения (в сантиметрах)
const int DIST_ENEMY_FOUND = 45;  // Оптимальная дальность для ринга
const int DIST_CLINCH = 6;   // Расстояние упора ковш в ковш

// ============================================================================
// СОСТОЯНИЯ РОБОТА И ПЕРЕМЕННЫЕ
// ============================================================================
enum State { SEARCH, BOOST, ATTACK, ESCAPE_BACK, ESCAPE_TURN, CLINCH_BACK, CLINCH_SIDE };
State currentState = SEARCH;

unsigned long actionStartTime = 0;
int currentAttackSpeed = 0; // Переменная для плавного разгона

QLineFollower lineSensor(LINE_SENSOR_PORT);
QUlasonicSensor ultrasonic(ULTRA_SENSOR_PORT);
QSmartMotor motorLeft(1);
QSmartMotor motorRight(2);

// Функция одновременного управления обоими моторами
void drive(int left, int right) {
    motorLeft.setSpeed(left);
    motorRight.setSpeed(right);
}

// ============================================================================
// ИНИЦИАЛИЗАЦИЯ
// ============================================================================
void setup() {
    lineSensor.begin();
    ultrasonic.begin();
    motorLeft.begin();
    motorRight.begin();

    drive(0, 0);
    delay(5000); // Обязательная 5-секундная пауза по правилам соревнований
}

// ============================================================================
// ОСНОВНОЙ ЦИКЛ ПРОГРАММЫ (Повторяется бесконечно)
// ============================================================================
void loop() {
    // 1. Постоянный опрос датчиков (миллион раз в секунду)
    int lineRaw = lineSensor.readStatus();
    int dist = ultrasonic.getDistance();
    unsigned long currentTime = millis();

    // 2. ГЛАВНЫЙ ПРИОРИТЕТ: ЗАЩИТА ОТ ОБРЫВА
    // Если датчик под ковшом увидел белую линию или воздух (0), прерываем всё!
    if (lineRaw == 0 && currentState != ESCAPE_BACK && currentState != ESCAPE_TURN) {
        drive(-SPEED_ESCAPE, -SPEED_ESCAPE); // Мгновенный силовой импульс НАЗАД
        currentState = ESCAPE_BACK;          // Включаем режим спасения
        actionStartTime = currentTime;       // Засекаем время старта маневра
    }

    // 3. УПРАВЛЕНИЕ ТАКТИКОЙ (Машина состояний)
    switch (currentState) {

        case SEARCH:
            // "Охотничья дуга" — робот активно режет углы ринга, а не крутится на месте
            drive(SPEED_SEARCH_MAX, SPEED_SEARCH_MAX / 3);

            if (dist > 0 && dist < DIST_ENEMY_FOUND) {
                currentState = BOOST; // Враг найден! Переходим к разгону
                actionStartTime = currentTime;
                currentAttackSpeed = SPEED_SEARCH_MAX;
            }
            break;

        case BOOST:
            // Плавный разгон моторов (Boost), чтобы колеса не буксовали и робот не вставал на дыбы
            currentAttackSpeed += 10;
            drive(currentAttackSpeed, currentAttackSpeed);

            if (currentAttackSpeed >= SPEED_ATTACK_MAX) {
                currentState = ATTACK; // Разогнались до максимума — переходим в полный таран
            }
            // Если враг резко увернулся еще на стадии разгона
            if (dist == 0 || dist > DIST_ENEMY_FOUND + 5) currentState = SEARCH;
            break;

        case ATTACK: {
            // "Wiggle-эффект" (виляние ковшом). Помогает твоему зеленому ковшу подлезть под врага
            int wiggle = (currentTime % 160 < 80) ? 12 : -12;
            drive(SPEED_ATTACK_MAX + wiggle, SPEED_ATTACK_MAX - wiggle);

            // Если уперлись ковшами (Клинч)
            if (dist > 0 && dist < DIST_CLINCH) {
                currentState = CLINCH_BACK;
                actionStartTime = currentTime;
            }
            // Инерция атаки 250 мс: если враг на миг исчез, робот продолжает таран, дожимая его
            else if (dist == 0 || dist > DIST_ENEMY_FOUND) {
                if (currentTime - actionStartTime > 250) currentState = SEARCH;
            } else {
                actionStartTime = currentTime; // Сбрасываем таймер, пока четко видим цель
            }
            break;
        }

        case CLINCH_BACK:
            // Роботы застряли лбами. Быстро отскакиваем назад
            drive(-90, -90);
            if (currentTime - actionStartTime > 180) {
                currentState = CLINCH_SIDE;
                actionStartTime = currentTime;
            }
            break;

        case CLINCH_SIDE:
            // Резко уходим во фланг (бок) противника, чтобы перехитрить его
            drive(-SPEED_ESCAPE, SPEED_ESCAPE);
            if (currentTime - actionStartTime > 220) currentState = ATTACK;
            break;

        case ESCAPE_BACK:
            // Робот едет НАЗАД на полную мощность от обрыва ринга
            drive(-SPEED_ESCAPE, -SPEED_ESCAPE);
            if (currentTime - actionStartTime > 480) { // Время увеличено под твой длинный ковш
                currentState = ESCAPE_TURN;            // Переходим к развороту
                actionStartTime = currentTime;
            }
            break;

        case ESCAPE_TURN:
            // Разворот на месте, чтобы уйти от края ринга лицом к центру
            drive(SPEED_ESCAPE, -SPEED_ESCAPE);
            if (currentTime - actionStartTime > 380) {
                currentState = SEARCH; // Безопасно развернулись — продолжаем охоту!
            }
            break;
    }
}