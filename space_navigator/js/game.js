/**
 * ============================================================================
 * ГЛАВНЫЙ КОНТРОЛЛЕР «КОСМИЧЕСКОГО НАВИГАТОРА»
 * ============================================================================
 * Назначение файла:
 *   1. Управление экранами приложения и общей верхней панелью.
 *   2. Авторизация пилота, переключение профилей и работа с модальными окнами.
 *   3. Запуск и управление тремя игровыми секторами: защита, орбита и трасса.
 *   4. Подсчет очков, таймеры, состояние станции и анимация игровых объектов.
 *   5. Формирование рейтинга отдельно для каждого сектора.
 *   6. Разблокировка астрономических фактов и отображение коллекции знаний.
 *
 * Архитектурное решение:
 *   Скрипт использует обычную IIFE-функцию и общий объект window.SpaceNavigator.
 *   Это сохраняет изоляцию переменных и позволяет запускать index.html напрямую
 *   через file:// без сборщика, сервера разработки и ES-модулей.
 *
 * Порядок подключения зависимостей указан в index.html:
 *   defense-config.js -> facts.js -> storage.js -> game.js -> main.js.
 * ============================================================================
 */
(function () {
  "use strict";

  // --------------------------------------------------------------------------
  // 1. ПОДКЛЮЧЕННЫЕ ДАННЫЕ И КОНСТАНТЫ
  // --------------------------------------------------------------------------

  /** Общий объект, в который предыдущие скрипты зарегистрировали данные. */
  const appData = window.SpaceNavigator;
  const difficultyConfig = appData.difficultyConfig;
  const difficultyNames = appData.difficultyNames;
  const orbitConfig = appData.orbitConfig;
  const facts = appData.facts;
  const loadData = appData.storage.loadData;
  const saveData = appData.storage.saveData;

  /** Ключ localStorage. При изменении структуры данных можно создать новую версию. */
  const STORAGE_KEY = "cosmicNavigator_v1";

  /** Корневой элемент приложения; все запросы DOM ограничены этой страницей. */
  const root = document.getElementById("space-navigator");

  if (!root) {
    console.error("Не найден корневой контейнер #space-navigator.");
    return;
  }

  /** Короткий псевдоним для получения DOM-элемента по идентификатору. */
  const $ = (id) => document.getElementById(id);

  /** Идентификаторы экранов, между которыми переключается приложение. */
  const screens = [
    "start-screen",
    "menu-screen",
    "game-screen",
    "result-screen",
    "rating-screen",
    "facts-screen"
  ];

  // --------------------------------------------------------------------------
  // 2. СОСТОЯНИЕ ПРИЛОЖЕНИЯ
  // --------------------------------------------------------------------------

  /** Все профили пилотов и их прогресс, загруженные из localStorage. */
  let data = loadData(STORAGE_KEY);

  /** Активный профиль. null означает, что пилот еще не авторизован. */
  let currentPilot = null;

  /** Выбранная сложность текущего запуска. По умолчанию — «Новичок». */
  let selectedDifficulty = "easy";

  /** Номер сектора, который будет запущен после подтверждения сложности. */
  let selectedSector = 1;

  /** Последний запущенный сектор нужен для корректного повтора попытки. */
  let lastPlayedSector = 1;

  /** Таймер короткой паузы между остановкой и появлением следующей цели. */
  let orbitNextTimeout = 0;

  /** Временная метка последнего кадра орбитальной анимации. */
  let orbitLastFrame = 0;

  /** Временная метка последнего кадра анимации корабля по нарисованному маршруту. */
  let routeLastFrame = 0;

  /** Параметры третьего сектора, вынесенные в конфигурационный модуль. */
  const routeConfig = appData.routeConfig;

  /** Объект текущего игрового раунда; null, если раунд не запущен. */
  let game = null;

  /** Идентификаторы таймеров и requestAnimationFrame для корректной очистки. */
  let gameLoopId = 0;
  let spawnTimerId = 0;
  let countdownId = 0;
  let toastId = 0;

  /** Флаг паузы: при true игровые объекты и обратный отсчет не движутся. */
  let paused = false;

  /** Сектор, выбранный для просмотра рейтинга. */
  let ratingSector = 1;

  /** Продолжительность раунда фиксируется при запуске и используется для шкалы. */
  let roundDuration = 45;

  // --------------------------------------------------------------------------
  // 3. ОБЩИЕ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
  // --------------------------------------------------------------------------

  /**
   * Нормализует позывной перед поиском или созданием профиля.
   * Удаляет пробелы по краям и заменяет несколько пробелов одним.
   *
   * @param {string} name — введенное пользователем имя.
   * @returns {string} Нормализованный позывной.
   */
  function normalizeName(name) {
    return name.trim().replace(/\s+/g, " ");
  }

  /**
   * Создает ключ профиля без учета регистра.
   * Например, Pilot, pilot и PILOT будут ссылаться на один профиль.
   *
   * @param {string} name — нормализованный позывной.
   * @returns {string} Ключ для объекта data.pilots.
   */
  function nameKey(name) {
    return normalizeName(name).toLocaleLowerCase("ru-RU");
  }

  /**
   * Дополняет старые профили новыми полями рейтинга.
   * Это важно для сохранений, созданных предыдущими версиями приложения:
   * отсутствующие значения не должны приводить к NaN или ошибкам сортировки.
   *
   * @param {Object} pilot — профиль пилота из localStorage.
   */
  function normalizePilotData(pilot) {
    const numericFields = [
      "score", "bestScore", "games", "wins",
      "sector1Best", "sector1Runs", "sector1Wins",
      "sector2Best", "sector2Runs", "sector2Wins",
      "sector3Best", "sector3Runs", "sector3Wins"
    ];

    numericFields.forEach((field) => {
      if (!Number.isFinite(Number(pilot[field]))) {
        pilot[field] = 0;
      }
    });

    pilot.sector1Cleared = Boolean(pilot.sector1Cleared);
    pilot.sector2Cleared = Boolean(pilot.sector2Cleared);
    pilot.sector3Cleared = Boolean(pilot.sector3Cleared);

    if (!Array.isArray(pilot.unlockedFacts)) {
      pilot.unlockedFacts = [];
    }
  }

  /**
   * Показывает указанный экран и обновляет доступные элементы верхней панели.
   * Навигационные кнопки отображаются в зависимости от контекста:
   *   - рейтинг и коллекция — в меню;
   *   - «Назад» — на экранах рейтинга, фактов и смены пилота;
   *   - пауза — только во время активной игровой миссии.
   *
   * @param {string} screenId — идентификатор экрана, который нужно показать.
   */
  function showScreen(screenId) {
    screens.forEach((id) => {
      $(id).classList.toggle("hidden", id !== screenId);
    });

    updateHeader(screenId);
  }

  /**
   * Управляет кнопками общей верхней панели.
   * Порядок элементов в HTML: рейтинг, коллекция, назад, пауза, имя пилота.
   * Поэтому кнопки располагаются непосредственно слева от плашки профиля.
   *
   * @param {string} screenId — экран, который сейчас активен.
   */
  function updateHeader(screenId) {
    const isMenu = screenId === "menu-screen";
    const isGame = screenId === "game-screen";
    const isReturnScreen = ["rating-screen", "facts-screen"].includes(screenId);
    const isSwitchScreen = screenId === "start-screen" && Boolean(currentPilot);

    $("open-rating").classList.toggle("hidden", !isMenu);
    $("open-facts").classList.toggle("hidden", !isMenu);
    $("header-back").classList.toggle("hidden", !(isReturnScreen || isSwitchScreen));
    $("pause-button").classList.toggle("hidden", !isGame);
    $("player-chip").classList.toggle("hidden", !currentPilot);

    if (currentPilot) {
      $("player-chip").textContent = `Пилот: ${currentPilot.name}`;
    } else {
      $("player-chip").textContent = "Пилот не выбран";
    }
  }

  /** Показывает короткое уведомление и автоматически убирает его через 2,3 секунды. */
  function showToast(message) {
    const previousToast = root.querySelector(".toast");

    if (previousToast) {
      previousToast.remove();
    }

    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    root.appendChild(toast);

    clearTimeout(toastId);
    toastId = setTimeout(() => toast.remove(), 2300);
  }

  /** Сохраняет текущую структуру профилей и сообщает об ошибке при запрете localStorage. */
  function persistData() {
    if (!saveData(STORAGE_KEY, data)) {
      showToast("Не удалось сохранить данные в этом браузере.");
      return false;
    }

    return true;
  }

  // --------------------------------------------------------------------------
  // 4. ПРОФИЛЬ ПИЛОТА И АВТОРИЗАЦИЯ
  // --------------------------------------------------------------------------

  /** Обновляет карточки секторов в центре управления согласно прогрессу пилота. */
  function updateMenu() {
    if (!currentPilot) {
      return;
    }

    normalizePilotData(currentPilot);
    $("sector1-status").textContent = currentPilot.sector1Cleared
      ? `✓ Пройден · рекорд ${currentPilot.sector1Best}`
      : "Доступен";

    // Второй сектор доступен после успешного прохождения защиты станции.
    const sector2Unlocked = currentPilot.sector1Cleared;
    $("sector2-status").textContent = currentPilot.sector2Cleared
      ? `✓ Пройден · рекорд ${currentPilot.sector2Best}`
      : sector2Unlocked ? "Доступен" : "🔒 Откроется после сектора 1";
    $("play-sector2").disabled = !sector2Unlocked;
    $("play-sector2").classList.toggle("secondary", !sector2Unlocked);

    // Третий сектор откроется после успешного прохождения орбитального контроля.
    const sector3Unlocked = currentPilot.sector2Cleared;
    $("sector3-status").textContent = currentPilot.sector3Cleared
      ? `✓ Пройден · рекорд ${currentPilot.sector3Best}`
      : sector3Unlocked ? "Доступен" : "🔒 Откроется после сектора 2";
    $("play-sector3").disabled = !sector3Unlocked;
    $("play-sector3").classList.toggle("secondary", !sector3Unlocked);

    updateHeader("menu-screen");
  }

  /**
   * Выполняет вход по позывному: проверяет ввод, загружает профиль или создает новый.
   * Повторный вход с тем же позывным (без учета регистра) продолжает сохраненный прогресс.
   */
  function login() {
    const name = normalizeName($("pilot-name").value);

    if (!name) {
      $("login-error").textContent = "Введите позывной, чтобы начать.";
      return;
    }

    if (name.length < 2) {
      $("login-error").textContent = "Позывной должен содержать минимум 2 символа.";
      return;
    }

    const key = nameKey(name);

    if (!data.pilots[key]) {
      data.pilots[key] = {
        name,
        createdAt: Date.now(),
        score: 0,
        bestScore: 0,
        games: 0,
        wins: 0,
        sector1Cleared: false,
        sector1Best: 0,
        sector1Runs: 0,
        sector1Wins: 0,
        sector2Cleared: false,
        sector2Best: 0,
        sector2Runs: 0,
        sector2Wins: 0,
        sector3Cleared: false,
        sector3Best: 0,
        sector3Runs: 0,
        sector3Wins: 0,
        unlockedFacts: []
      };
    }

    currentPilot = data.pilots[key];
    normalizePilotData(currentPilot);
    persistData();

    $("login-error").textContent = "";
    updateMenu();
    showScreen("menu-screen");
  }

  /** Открывает небольшое модальное окно при нажатии на имя активного пилота. */
  function openProfileModal() {
    if (!currentPilot || $("menu-screen").classList.contains("hidden")) {
      return;
    }

    $("profile-modal").classList.remove("hidden");
  }

  /** Закрывает окно управления профилем без изменения текущего пользователя. */
  function closeProfileModal() {
    $("profile-modal").classList.add("hidden");
  }

  /**
   * Переводит пользователя на экран авторизации для выбора другого пилота.
   * Текущий профиль не удаляется и не изменяется — его данные уже сохранены.
   * Кнопка «Назад» в верхней панели позволит вернуться в меню под прежним профилем.
   */
  function switchPilot() {
    closeProfileModal();
    $("pilot-name").value = "";
    $("login-error").textContent = "";
    showScreen("start-screen");
  }

  /** Возвращает пользователя в центр управления, не меняя активный профиль. */
  function backToPreviousProfile() {
    if (currentPilot) {
      showScreen("menu-screen");
      updateMenu();
    } else {
      showScreen("start-screen");
    }
  }

  // --------------------------------------------------------------------------
  // 5. ВЫБОР СЛОЖНОСТИ И ЗАПУСК СЕКТОРА
  // --------------------------------------------------------------------------

  /** Обновляет сложность и визуально выделяет выбранную кнопку в модальном окне. */
  function setDifficulty(value) {
    if (!difficultyConfig[value]) {
      return;
    }

    selectedDifficulty = value;

    root.querySelectorAll("#difficulty-picker button[data-difficulty]").forEach((button) => {
      button.classList.toggle("selected", button.dataset.difficulty === value);
    });
  }

  /** Открывает модальное окно выбора сложности после нажатия «Войти в сектор». */
  function openDifficultyModal() {
    if (!currentPilot) {
      showToast("Сначала войдите под именем пилота.");
      return;
    }

    $("difficulty-modal").classList.remove("hidden");
  }

  /** Закрывает окно выбора сложности, не запуская игровой раунд. */
  function closeDifficultyModal() {
    $("difficulty-modal").classList.add("hidden");
  }

  /** Подтверждает выбор сложности и начинает первый сектор. */
  function confirmDifficulty() {
    closeDifficultyModal();

    if (selectedSector === 2) {
      startSector2();
    } else if (selectedSector === 3) {
      startSector3();
    } else {
      startSector1();
    }
  }

  /**
   * Инициализирует новую попытку в секторе «Защита станции».
   * Все показатели создаются заново, чтобы предыдущий раунд не влиял на новый.
   */
  function startSector1() {
    const config = difficultyConfig[selectedDifficulty];

    if (!config) {
      showToast("Не удалось определить уровень сложности. Выбери его еще раз.");
      return;
    }

    clearGameTimers();
    selectedSector = 1;
    lastPlayedSector = 1;
    setGameVisualMode(1);

    roundDuration = config.duration;
    game = {
      sector: 1,
      score: 0,
      time: config.duration,
      hp: config.stationHp,
      hpMax: config.stationHp,
      destroyed: 0,
      hits: 0,
      combo: 0,
      maxCombo: 0,
      asteroids: [],
      shots: [],
      active: true,
      config,
      difficulty: selectedDifficulty,
      startedAt: Date.now()
    };

    paused = false;
    $("pause-overlay").classList.add("hidden");
    root.querySelectorAll(".asteroid, .shot").forEach((element) => element.remove());

    // При новом раунде станция возвращается к исходному внешнему состоянию.
    $("station").style.opacity = "1";
    $("station").classList.remove("station-damaged");

    updateGameHud();
    showScreen("game-screen");

    // Отдельный интервал отвечает за появление новых астероидов.
    spawnTimerId = setInterval(spawnAsteroid, config.spawnMs);

    // Отдельный секундный таймер отвечает за обратный отсчет.
    countdownId = setInterval(() => {
      if (!game || !game.active || paused) {
        return;
      }

      game.time = Math.max(0, game.time - 1);
      updateGameHud();

      if (game.time <= 0) {
        finishSector(true, "Время вышло — станция выдержала волну!");
      }
    }, 1000);

    // Запускаем покадровую анимацию перемещения астероидов и ракет.
    gameLoopId = requestAnimationFrame(gameFrame);

    // Первые цели появляются сразу, чтобы игровое поле не оставалось пустым.
    for (let index = 0; index < 2; index += 1) {
      setTimeout(() => {
        if (game && game.active && !paused) {
          spawnAsteroid();
        }
      }, index * 550);
    }
  }

  /**
   * Запускает сектор «Орбитальный контроль».
   * В отличие от первого сектора здесь одна миссия состоит из серии остановок:
   * корабль непрерывно движется по окружности, а после каждой попытки получает
   * новую целевую дугу. Положение корабля между заданиями не сбрасывается.
   */
  function startSector2() {
    const config = orbitConfig[selectedDifficulty];

    if (!config || !currentPilot || !currentPilot.sector1Cleared) {
      showToast("Сначала успешно пройди первый сектор.");
      updateMenu();
      showScreen("menu-screen");
      return;
    }

    clearGameTimers();
    selectedSector = 2;
    lastPlayedSector = 2;
    setGameVisualMode(2);

    roundDuration = config.taskTime;
    game = {
      sector: 2,
      score: 0,
      time: config.taskTime,
      taskTime: config.taskTime,
      tasksTotal: config.tasks,
      tasksDone: 0,
      successes: 0,
      misses: 0,
      combo: 0,
      maxCombo: 0,
      angle: Math.random() * 360,
      speed: config.speed,
      targetWidth: config.targetWidth,
      targetAngle: 0,
      resolving: false,
      active: true,
      config,
      difficulty: selectedDifficulty,
      startedAt: Date.now()
    };

    paused = false;
    orbitLastFrame = 0;
    $("pause-overlay").classList.add("hidden");
    $("orbit-status").textContent = "Лови момент и тормози в жёлтой зоне";
    $("orbit-accuracy").textContent = "—";
    createNextOrbitTarget();
    updateGameHud();
    renderOrbitScene();
    showScreen("game-screen");

    // Отсчет запускается заново для каждой целевой зоны.
    countdownId = setInterval(() => {
      if (!game || !game.active || game.sector !== 2 || paused || game.resolving) {
        return;
      }

      game.time = Math.max(0, game.time - 1);
      updateGameHud();

      if (game.time <= 0) {
        resolveOrbitTask(false, "Время вышло — цель пропущена");
      }
    }, 1000);

    gameLoopId = requestAnimationFrame(orbitFrame);
  }

  /** Переключает видимость сцены и вспомогательных панелей между тремя секторами. */
  function setGameVisualMode(sector) {
    const isOrbit = sector === 2;
    const isRoute = sector === 3;
    $("game-sector-title").textContent = isOrbit
      ? "Сектор 2 / Орбитальный контроль"
      : isRoute ? "Сектор 3 / Космическая трасса" : "Сектор 1 / Защита станции";
    $("arena").setAttribute(
      "aria-label",
      isOrbit
        ? "Орбитальная трасса: остановите корабль в целевой зоне"
        : isRoute ? "Космическая трасса: нарисуйте безопасный маршрут до станции"
          : "Игровое поле: нажимайте на астероиды для уничтожения"
    );
    $("station").classList.toggle("hidden", isOrbit || isRoute);
    $("orbit-scene").classList.toggle("hidden", !isOrbit);
    $("route-scene").classList.toggle("hidden", !isRoute);
    $("orbit-progress-wrap").classList.toggle("hidden", !isOrbit);
    $("orbit-brake").classList.toggle("hidden", !isOrbit);
    $("route-progress-wrap").classList.toggle("hidden", !isRoute);
    $("route-launch").classList.toggle("hidden", !isRoute);
    $("route-clear").classList.toggle("hidden", !isRoute);
    $("defense-help").classList.toggle("hidden", isOrbit || isRoute);
    $("defense-controls").classList.toggle("hidden", isOrbit || isRoute);
    $("orbit-help").classList.toggle("hidden", !isOrbit);
    $("route-help").classList.toggle("hidden", !isRoute);
    $("health-label").classList.toggle("hidden", isOrbit || isRoute);
    $("health-fill").parentElement.classList.toggle("hidden", isOrbit || isRoute);
    $("health-label").previousElementSibling.classList.toggle("hidden", isOrbit || isRoute);

    const statLabels = root.querySelectorAll(".side > .panel:first-child .stat span");
    if (statLabels[2]) statLabels[2].textContent = isOrbit || isRoute ? "Серия" : "Комбо";
    if (statLabels[3]) statLabels[3].textContent = isOrbit ? "Заданий выполнено" : isRoute ? "Маршрутов построено" : "Астероиды сбиты";
  }

  /** Создает следующую целевую зону впереди по направлению движения корабля. */
  function createNextOrbitTarget() {
    const offset = 75 + Math.random() * 115;
    game.targetAngle = normalizeAngle(game.angle + offset);
    game.targetWidth = game.config.targetWidth;
    game.resolving = false;
    game.time = game.taskTime;
    updateGameHud();
    renderOrbitScene();
  }

  /** Приводит угол к диапазону от 0 до 360 градусов. */
  function normalizeAngle(angle) {
    return ((angle % 360) + 360) % 360;
  }

  /** Возвращает минимальную разницу между двумя углами с учетом перехода через 0°. */
  function angleDifference(first, second) {
    const difference = Math.abs(normalizeAngle(first) - normalizeAngle(second));
    return Math.min(difference, 360 - difference);
  }

  /** Переводит полярные координаты в координаты SVG-сцены. */
  // --------------------------------------------------------------------------
  // 5.3. СЕКТОР 3: КОСМИЧЕСКАЯ ТРАССА
  // --------------------------------------------------------------------------

  /** Запускает третий сектор и генерирует первый набор маяков и опасностей. */
  function startSector3() {
    const config = routeConfig[selectedDifficulty];
    if (!config || !currentPilot || !currentPilot.sector2Cleared) {
      showToast("Сначала успешно пройди второй сектор.");
      updateMenu();
      showScreen("menu-screen");
      return;
    }

    clearGameTimers();
    selectedSector = 3;
    lastPlayedSector = 3;
    setGameVisualMode(3);
    roundDuration = config.taskTime;
    game = {
      sector: 3,
      score: 0,
      time: config.taskTime,
      taskTime: config.taskTime,
      tasksTotal: config.tasks,
      tasksDone: 0,
      successes: 0,
      misses: 0,
      combo: 0,
      maxCombo: 0,
      routePoints: [],
      routeDrawing: false,
      routeLaunched: false,
      routeResolving: false,
      routeDistance: 0,
      routeLength: 0,
      routeAnalysis: null,
      routeShip: { x: 70, y: 250 },
      beacons: [],
      hazards: [],
      config,
      difficulty: selectedDifficulty,
      active: true,
      startedAt: Date.now()
    };

    paused = false;
    routeLastFrame = 0;
    $("pause-overlay").classList.add("hidden");
    $("route-status").textContent = "Проведи маршрут от корабля до станции через все маяки";
    $("route-line").setAttribute("points", "");
    $("route-launch").disabled = true;
    createRouteTask();
    updateGameHud();
    showScreen("game-screen");

    // Таймер работает только на этапе проектирования маршрута.
    countdownId = setInterval(() => {
      if (!game || !game.active || game.sector !== 3 || paused || game.routeLaunched || game.routeResolving) return;
      game.time = Math.max(0, game.time - 1);
      updateGameHud();
      if (game.time <= 0) resolveRouteTask(false, "Время на построение маршрута вышло");
    }, 1000);
  }

  /** Генерирует новую трассу, размещая маяки и препятствия между стартом и финишем. */
  function createRouteTask() {
    if (!game || game.sector !== 3) return;
    const beaconCount = randomInt(game.config.beacons[0], game.config.beacons[1]);
    const hazardCount = randomInt(game.config.hazards[0], game.config.hazards[1]);
    game.routePoints = [];
    game.routeDrawing = false;
    game.routeLaunched = false;
    game.routeResolving = false;
    game.routeDistance = 0;
    game.routeLength = 0;
    game.routeShip = { x: 70, y: 250 };
    game.time = game.taskTime;
    game.beacons = [];
    game.hazards = [];

    // Маяки располагаются по всей ширине поля и не попадают в стартовую/финишную зоны.
    const beaconXs = [];
    for (let index = 0; index < beaconCount; index += 1) {
      beaconXs.push(175 + index * (450 / Math.max(1, beaconCount - 1)) + randomInt(-24, 24));
    }
    beaconXs.forEach((x, index) => {
      game.beacons.push({ id: index, x, y: randomInt(90, 410), radius: 25, hit: false });
    });

    // Опасные области генерируются отдельно от маяков, чтобы трассу можно было пройти.
    for (let index = 0; index < hazardCount; index += 1) {
      let hazard;
      let attempts = 0;
      do {
        hazard = { x: randomInt(145, 655), y: randomInt(75, 425), r: randomInt(24, 34) };
        attempts += 1;
      } while (attempts < 30 && game.beacons.some((beacon) => Math.hypot(beacon.x - hazard.x, beacon.y - hazard.y) < 85));
      game.hazards.push(hazard);
    }
    renderRouteScene();
    $("route-launch").disabled = true;
    $("route-clear").classList.remove("hidden");
    $("route-status").textContent = "Зажми корабль и проведи маршрут до станции";
    $("route-progress").textContent = `${game.tasksDone} / ${game.tasksTotal}`;
    $("route-successes").textContent = String(game.successes);
    $("route-beacons-hit").textContent = "0";
    updateGameHud();
  }

  /** Возвращает случайное целое число в заданном диапазоне включительно. */
  function randomInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }

  /** Перерисовывает SVG-элементы трассы, не пересоздавая саму игровую сцену. */
  function renderRouteScene() {
    if (!game || game.sector !== 3) return;
    const beaconRoot = $("route-beacons");
    const hazardRoot = $("route-hazards");
    beaconRoot.innerHTML = "";
    hazardRoot.innerHTML = "";

    game.hazards.forEach((hazard) => {
      const circle = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("cx", hazard.x);
      circle.setAttribute("cy", hazard.y);
      circle.setAttribute("r", hazard.r);
      circle.setAttribute("class", "route-hazard");
      hazardRoot.appendChild(circle);
    });

    game.beacons.forEach((beacon, index) => {
      const group = document.createElementNS("http://www.w3.org/2000/svg", "g");
      group.setAttribute("class", `route-beacon${beacon.hit ? " hit" : ""}`);
      const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      ring.setAttribute("cx", beacon.x);
      ring.setAttribute("cy", beacon.y);
      ring.setAttribute("r", beacon.radius);
      const dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      dot.setAttribute("cx", beacon.x);
      dot.setAttribute("cy", beacon.y);
      dot.setAttribute("r", 5);
      const label = document.createElementNS("http://www.w3.org/2000/svg", "text");
      label.setAttribute("x", beacon.x);
      label.setAttribute("y", beacon.y + 4);
      label.textContent = String(index + 1);
      group.append(ring, dot, label);
      beaconRoot.appendChild(group);
    });

    $("route-line").setAttribute("points", game.routePoints.map((point) => `${point.x.toFixed(1)},${point.y.toFixed(1)}`).join(" "));
    $("route-ship").setAttribute("cx", game.routeShip.x);
    $("route-ship").setAttribute("cy", game.routeShip.y);
    $("route-ship-nose").setAttribute("transform", `translate(${game.routeShip.x - 70} ${game.routeShip.y - 250})`);
  }

  /** Преобразует координаты указателя в систему координат SVG viewBox. */
  function routePointerPosition(event) {
    const bounds = $("route-svg").getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(800, (event.clientX - bounds.left) / bounds.width * 800)),
      y: Math.max(0, Math.min(500, (event.clientY - bounds.top) / bounds.height * 500))
    };
  }

  /** Начинает рисование только в непосредственной близости от стартового корабля. */
  function beginRouteDrawing(event) {
    if (!game || !game.active || game.sector !== 3 || paused || game.routeLaunched || game.routeResolving || !$("route-launch").disabled) return;
    const point = routePointerPosition(event);
    const hasStartedRoute = game.routePoints.length > 1;
    const routeTail = hasStartedRoute
      ? game.routePoints[game.routePoints.length - 1]
      : { x: 70, y: 250 };
    if (Math.hypot(point.x - routeTail.x, point.y - routeTail.y) > 38) {
      showFeedback(hasStartedRoute ? "Продолжи от конца нарисованной линии" : "Начни маршрут от корабля");
      return;
    }
    event.preventDefault();
    $("route-svg").setPointerCapture(event.pointerId);
    game.routeDrawing = true;
    if (!hasStartedRoute) game.routePoints = [{ x: 70, y: 250 }];
    $("route-launch").disabled = true;
    renderRouteScene();
  }

  /** Добавляет точки маршрута по мере движения мыши или касания. */
  function moveRouteDrawing(event) {
    if (!game || game.sector !== 3 || !game.routeDrawing || paused) return;
    const point = routePointerPosition(event);
    const previous = game.routePoints[game.routePoints.length - 1];
    if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 6) {
      game.routePoints.push(point);
      renderRouteScene();
    }
  }

  /** Завершает ввод траектории и активирует запуск только при достижении станции. */
  function endRouteDrawing(event) {
    if (!game || game.sector !== 3 || !game.routeDrawing) return;
    game.routeDrawing = false;
    const point = routePointerPosition(event);
    if (Math.hypot(point.x - 730, point.y - 250) <= 58) {
      game.routePoints.push({ x: 730, y: 250 });
      renderRouteScene();
      $("route-launch").disabled = false;
      $("route-status").textContent = "Маршрут готов. Проверь маяки и запусти корабль";
    } else {
      $("route-status").textContent = "Продолжи маршрут от конца линии и доведи его до станции";
    }
  }

  /** Удаляет нарисованную линию и позволяет построить новый маршрут. */
  function clearRouteDrawing() {
    if (!game || game.sector !== 3 || game.routeLaunched || game.routeResolving) return;
    game.routePoints = [];
    game.routeDrawing = false;
    $("route-launch").disabled = true;
    $("route-status").textContent = "Маршрут очищен. Начни заново от корабля";
    renderRouteScene();
  }

  /** Запускает корабль по зафиксированной траектории и рассчитывает параметры пути. */
  function launchRoute() {
    if (!game || !game.active || game.sector !== 3 || paused || game.routeLaunched || game.routeResolving || game.routePoints.length < 2) return;
    game.routeLaunched = true;
    clearInterval(countdownId);
    countdownId = 0;
    game.routeAnalysis = analyzeRoute(game.routePoints);
    game.routeLength = game.routeAnalysis.length;
    game.routeDistance = 0;
    game.routeShip = { ...game.routePoints[0] };
    $("route-launch").disabled = true;
    $("route-clear").classList.add("hidden");
    $("route-status").textContent = "Корабль следует по заданной траектории…";
    routeLastFrame = 0;
    gameLoopId = requestAnimationFrame(routeFrame);
  }

  /** Анализирует длину, прохождение маяков, опасности и резкость поворотов. */
  function analyzeRoute(points) {
    let length = 0;
    let sharpTurns = 0;
    const segments = [];
    for (let index = 1; index < points.length; index += 1) {
      const a = points[index - 1];
      const b = points[index];
      const segmentLength = Math.hypot(b.x - a.x, b.y - a.y);
      length += segmentLength;
      segments.push({ a, b });
    }

    for (let index = 1; index < points.length - 1; index += 1) {
      const before = points[index - 1];
      const current = points[index];
      const after = points[index + 1];
      const first = { x: current.x - before.x, y: current.y - before.y };
      const second = { x: after.x - current.x, y: after.y - current.y };
      const dot = first.x * second.x + first.y * second.y;
      const denominator = Math.hypot(first.x, first.y) * Math.hypot(second.x, second.y) || 1;
      const angle = Math.acos(Math.max(-1, Math.min(1, dot / denominator))) * 180 / Math.PI;
      if (angle > 55) sharpTurns += 1;
    }

    const beaconResults = game.beacons.map((beacon) => ({
      beacon,
      hit: segments.some((segment) => distanceToSegment(beacon, segment.a, segment.b) <= beacon.radius)
    }));
    const hazardHits = game.hazards.filter((hazard) => segments.some((segment) =>
      distanceToSegment(hazard, segment.a, segment.b) <= hazard.r + 12
    ));
    return {
      length,
      ratio: length / Math.hypot(660, 0),
      sharpTurns,
      beaconResults,
      hitBeacons: beaconResults.filter((item) => item.hit).length,
      hazardHits
    };
  }

  /** Находит кратчайшее расстояние от точки до отрезка маршрута. */
  function distanceToSegment(point, start, end) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const denominator = dx * dx + dy * dy || 1;
    const t = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / denominator));
    return Math.hypot(point.x - (start.x + t * dx), point.y - (start.y + t * dy));
  }

  /** Покадрово перемещает корабль по сегментам сохраненного маршрута. */
  function routeFrame(timestamp) {
    if (!game || !game.active || game.sector !== 3) return;
    if (!paused && game.routeLaunched && !game.routeResolving) {
      const delta = routeLastFrame ? Math.min((timestamp - routeLastFrame) / 1000, 0.05) : 0;
      game.routeDistance += game.config.speed * delta;
      let remaining = game.routeDistance;
      let position = game.routePoints[0];
      for (let index = 1; index < game.routePoints.length; index += 1) {
        const previous = game.routePoints[index - 1];
        const next = game.routePoints[index];
        const segmentLength = Math.hypot(next.x - previous.x, next.y - previous.y);
        if (remaining <= segmentLength) {
          const progress = segmentLength ? remaining / segmentLength : 1;
          position = { x: previous.x + (next.x - previous.x) * progress, y: previous.y + (next.y - previous.y) * progress };
          break;
        }
        remaining -= segmentLength;
        position = next;
      }
      game.routeShip = position;
      $("route-ship").setAttribute("cx", position.x);
      $("route-ship").setAttribute("cy", position.y);
      $("route-ship-nose").setAttribute("transform", `translate(${position.x - 70} ${position.y - 250})`);
      if (game.routeDistance >= game.routeLength) {
        completeRouteTask();
        return;
      }
    }
    routeLastFrame = timestamp;
    gameLoopId = requestAnimationFrame(routeFrame);
  }

  /** Начисляет очки по качеству маршрута и переводит игрока к следующему заданию. */
  function completeRouteTask() {
    if (!game || !game.active || game.sector !== 3 || game.routeResolving) return;
    game.routeResolving = true;
    const result = game.routeAnalysis || analyzeRoute(game.routePoints);
    const allBeacons = result.hitBeacons === game.beacons.length;
    const noHazards = result.hazardHits.length === 0;
    const atDestination = Math.hypot(game.routePoints[game.routePoints.length - 1].x - 730, game.routePoints[game.routePoints.length - 1].y - 250) <= 1;
    const success = allBeacons && noHazards && atDestination;
    let points = 0;
    const details = [];

    if (success) {
      points += 100;
      if (allBeacons) points += 50;
      if (result.ratio <= 1.35) points += 25;
      if (noHazards) points += 30;
      points += Math.max(0, 20 - result.sharpTurns * 5);
      game.successes += 1;
      game.combo += 1;
      game.maxCombo = Math.max(game.maxCombo, game.combo);
      if (game.combo === 2) points += 10;
      else if (game.combo === 3) points += 20;
      else if (game.combo >= 5 && game.combo % 5 === 0) points += 50;
      details.push("маршрут пройден");
    } else {
      game.misses += 1;
      game.combo = 0;
      points -= 20;
      if (!allBeacons) { points -= (game.beacons.length - result.hitBeacons) * 20; details.push(`пропущено маяков: ${game.beacons.length - result.hitBeacons}`); }
      if (!noHazards) { points -= result.hazardHits.length * 35; details.push(`опасные зоны: ${result.hazardHits.length}`); }
      details.push("маршрут не соответствует условиям");
    }
    const finalPoints = Math.round(points * game.config.multiplier);
    game.score = Math.max(0, game.score + finalPoints);
    game.tasksDone += 1;
    game.routeAnalysis.beaconResults.forEach((item) => { item.beacon.hit = item.hit; });
    $("route-beacons-hit").textContent = String(result.hitBeacons);
    $("route-status").textContent = `${success ? "УСПЕШНО" : "ОШИБКА"} · ${details.join(" · ")} · ${finalPoints >= 0 ? "+" : ""}${finalPoints}`;
    showFeedback($("route-status").textContent);
    updateGameHud();

    if (game.tasksDone >= game.tasksTotal) {
      orbitNextTimeout = setTimeout(finishRouteSector, 850);
      return;
    }
    orbitNextTimeout = setTimeout(() => {
      if (!game || !game.active || game.sector !== 3) return;
      clearInterval(countdownId);
      createRouteTask();
      countdownId = setInterval(() => {
        if (!game || !game.active || game.sector !== 3 || paused || game.routeLaunched || game.routeResolving) return;
        game.time = Math.max(0, game.time - 1);
        updateGameHud();
        if (game.time <= 0) resolveRouteTask(false, "Время на построение маршрута вышло");
      }, 1000);
    }, 850);
  }

  /** Учитывает тайм-аут или незавершенный маршрут как отдельное неудачное задание. */
  function resolveRouteTask(reachedEnd, message) {
    if (!game || !game.active || game.sector !== 3 || game.routeResolving) return;
    game.routeResolving = true;
    game.routeDrawing = false;
    game.routeLaunched = false;
    game.tasksDone += 1;
    game.misses += 1;
    game.combo = 0;
    game.score = Math.max(0, game.score - Math.round(25 * game.config.multiplier));
    $("route-status").textContent = `${message} · −${Math.round(25 * game.config.multiplier)}`;
    showFeedback(message);
    updateGameHud();
    if (game.tasksDone >= game.tasksTotal) {
      orbitNextTimeout = setTimeout(finishRouteSector, 700);
      return;
    }
    orbitNextTimeout = setTimeout(() => {
      if (!game || !game.active || game.sector !== 3) return;
      clearInterval(countdownId);
      createRouteTask();
      countdownId = setInterval(() => {
        if (!game || !game.active || game.sector !== 3 || paused || game.routeLaunched || game.routeResolving) return;
        game.time = Math.max(0, game.time - 1);
        updateGameHud();
        if (game.time <= 0) resolveRouteTask(false, "Время на построение маршрута вышло");
      }, 1000);
    }, 700);
  }

  /** Сохраняет итог третьего сектора и открывает факт при успешном результате. */
  function finishRouteSector() {
    if (!game || !game.active || game.sector !== 3 || !currentPilot) return;
    game.active = false;
    clearGameTimers();
    const pilot = currentPilot;
    normalizePilotData(pilot);
    const threshold = Math.ceil(game.tasksTotal * 0.7);
    const success = game.successes >= threshold;
    pilot.sector3Runs += 1;
    pilot.games += 1;
    pilot.score += game.score;
    pilot.bestScore = Math.max(pilot.bestScore, game.score);
    pilot.sector3Best = Math.max(pilot.sector3Best, game.score);
    if (success) {
      pilot.sector3Wins += 1;
      pilot.wins += 1;
      pilot.sector3Cleared = true;
    }
    persistData();
    $("result-kicker").textContent = success ? "Трасса пройдена" : "Требуется повторная попытка";
    $("result-title").textContent = success ? "Сектор завершен" : "Маршрут нуждается в доработке";
    $("result-score").textContent = game.score.toLocaleString("ru-RU");
    $("result-message").textContent = success
      ? `Успешных маршрутов: ${game.successes} из ${game.tasksTotal}. Космическая трасса покорена.`
      : `Успешных маршрутов: ${game.successes} из ${game.tasksTotal}. Для прохождения нужно не менее ${threshold}.`;
    $("result-destroyed-label").textContent = "Заданий выполнено";
    $("result-hits-label").textContent = "Успешных маршрутов";
    $("result-destroyed").textContent = String(game.tasksDone);
    $("result-hits").textContent = String(game.successes);
    $("result-combo").textContent = String(game.maxCombo);
    $("result-difficulty").textContent = difficultyNames[game.difficulty] || game.config.label;
    $("reward-fact").classList.add("hidden");
    if (success) { unlockRandomFact(); persistData(); }
    showScreen("result-screen");
  }

  function orbitPoint(angle, radius) {
    const radians = (angle - 90) * Math.PI / 180;
    return {
      x: 300 + Math.cos(radians) * radius,
      y: 215 + Math.sin(radians) * radius
    };
  }

  /** Формирует SVG-путь для цветной дуги целевой зоны. */
  function createOrbitArcPath(centerAngle, width) {
    const start = orbitPoint(centerAngle - width / 2, 145);
    const end = orbitPoint(centerAngle + width / 2, 145);
    const largeArc = width > 180 ? 1 : 0;
    return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A 145 145 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
  }

  /** Обновляет координаты корабля и положение целевого сектора в SVG. */
  function renderOrbitScene() {
    if (!game || game.sector !== 2) return;

    const ship = orbitPoint(game.angle, 145);
    // Нос корабля направлен по касательной к орбите, то есть по ходу движения.
    $("orbit-ship").setAttribute("transform", `translate(${ship.x.toFixed(2)} ${ship.y.toFixed(2)}) rotate(${game.angle + 90})`);
    $("orbit-target").setAttribute("d", createOrbitArcPath(game.targetAngle, game.targetWidth));
    $("orbit-progress").textContent = `${game.tasksDone} / ${game.tasksTotal}`;
    $("orbit-successes").textContent = String(game.successes);
    $("combo-value").textContent = `×${game.combo}`;
  }

  /** Покадрово перемещает корабль по орбите с учетом реального времени кадра. */
  function orbitFrame(timestamp) {
    if (!game || !game.active || game.sector !== 2) return;

    if (!paused && !game.resolving) {
      const delta = orbitLastFrame ? Math.min((timestamp - orbitLastFrame) / 1000, 0.05) : 0;
      game.angle = normalizeAngle(game.angle + game.speed * delta);
      renderOrbitScene();
    }

    orbitLastFrame = timestamp;
    gameLoopId = requestAnimationFrame(orbitFrame);
  }

  /** Обрабатывает торможение и рассчитывает точность попадания в целевую дугу. */
  function brakeOrbitShip() {
    if (!game || !game.active || game.sector !== 2 || paused || game.resolving) return;
    resolveOrbitTask(true);
  }

  /**
   * Завершает одну орбитальную задачу. Даже при промахе корабль не возвращается
   * в исходную точку: после короткой паузы он продолжает движение к новой цели.
   */
  function resolveOrbitTask(wasBraked, timeoutMessage) {
    if (!game || !game.active || game.sector !== 2 || game.resolving) return;

    game.resolving = true;
    const difference = angleDifference(game.angle, game.targetAngle);
    const insideZone = difference <= game.targetWidth / 2;
    let award = 0;
    let resultText = timeoutMessage || "";

    if (wasBraked) {
      // Награда возможна только внутри самой целевой дуги. Внутри нее
      // точность дополнительно делится на четыре диапазона качества.
      if (!insideZone) {
        resultText = `ПРОМАХ · ${difference.toFixed(1)}°`;
      } else if (difference <= 5) {
        award = 100;
        resultText = `ИДЕАЛЬНО · ${difference.toFixed(1)}°`;
      } else if (difference <= 12) {
        award = 70;
        resultText = `ОТЛИЧНО · ${difference.toFixed(1)}°`;
      } else if (difference <= 20) {
        award = 40;
        resultText = `ХОРОШО · ${difference.toFixed(1)}°`;
      } else {
        award = 20;
        resultText = `В ЗОНЕ · ${difference.toFixed(1)}°`;
      }
    }

    game.tasksDone += 1;

    if (award > 0) {
      game.successes += 1;
      game.combo += 1;
      game.maxCombo = Math.max(game.maxCombo, game.combo);

      // Серия точных остановок дает небольшую дополнительную награду.
      const comboBonus = game.combo >= 5 && game.combo % 5 === 0
        ? 50
        : game.combo === 3 ? 20 : game.combo === 2 ? 10 : 0;
      const finalAward = Math.round((award + comboBonus) * game.config.multiplier);
      game.score += finalAward;
      resultText += ` · +${finalAward}`;
    } else {
      game.misses += 1;
      game.combo = 0;
      game.score = Math.max(0, game.score - Math.round(25 * game.config.multiplier));
      resultText = `${resultText || "ПРОМАХ"} · −${Math.round(25 * game.config.multiplier)}`;
    }

    $("orbit-status").textContent = resultText;
    $("orbit-accuracy").textContent = `${difference.toFixed(1)}°`;
    showFeedback(resultText);
    updateGameHud();

    if (game.tasksDone >= game.tasksTotal) {
      orbitNextTimeout = setTimeout(finishOrbitSector, 650);
      return;
    }

    // Корабль стоит только на время показа результата; затем он продолжает
    // движение с того же угла, а следующая цель генерируется впереди по орбите.
    orbitNextTimeout = setTimeout(() => {
      if (!game || !game.active || game.sector !== 2) return;
      createNextOrbitTarget();
    }, 650);
  }

  /** Завершает серию из 10, 15 или 20 остановок и сохраняет результат пилота. */
  function finishOrbitSector() {
    if (!game || !game.active || game.sector !== 2 || !currentPilot) return;

    game.active = false;
    clearGameTimers();

    const pilot = currentPilot;
    normalizePilotData(pilot);
    const successThreshold = Math.ceil(game.tasksTotal * 0.7);
    const success = game.successes >= successThreshold;

    pilot.sector2Runs += 1;
    pilot.games += 1;
    pilot.score += game.score;
    pilot.bestScore = Math.max(pilot.bestScore, game.score);
    pilot.sector2Best = Math.max(pilot.sector2Best, game.score);

    if (success) {
      pilot.sector2Wins += 1;
      pilot.wins += 1;
      pilot.sector2Cleared = true;
    }

    persistData();

    $("result-kicker").textContent = success ? "Орбита стабилизирована" : "Требуется повторная попытка";
    $("result-title").textContent = success ? "Сектор завершен" : "Цели выполнены недостаточно точно";
    $("result-score").textContent = game.score.toLocaleString("ru-RU");
    $("result-message").textContent = success
      ? `Точных остановок: ${game.successes} из ${game.tasksTotal}. Следующий сектор разблокирован.`
      : `Точных остановок: ${game.successes} из ${game.tasksTotal}. Для прохождения нужно не менее ${successThreshold}.`;
    $("result-destroyed-label").textContent = "Заданий выполнено";
    $("result-hits-label").textContent = "Точных остановок";
    $("result-destroyed").textContent = String(game.tasksDone);
    $("result-hits").textContent = String(game.successes);
    $("result-combo").textContent = String(game.maxCombo);
    $("result-difficulty").textContent = difficultyNames[game.difficulty] || game.config.label;
    $("reward-fact").classList.add("hidden");

    if (success) {
      unlockRandomFact();
      persistData();
    }

    showScreen("result-screen");
  }

  /** Останавливает все таймеры и анимационный цикл текущей попытки. */
  function clearGameTimers() {
    clearInterval(spawnTimerId);
    clearInterval(countdownId);
    cancelAnimationFrame(gameLoopId);
    clearTimeout(orbitNextTimeout);
    orbitNextTimeout = 0;
    orbitLastFrame = 0;
    routeLastFrame = 0;

    spawnTimerId = 0;
    countdownId = 0;
    gameLoopId = 0;
  }

  // --------------------------------------------------------------------------
  // 6. ИГРОВЫЕ ОБЪЕКТЫ: АСТЕРОИДЫ И РАКЕТЫ
  // --------------------------------------------------------------------------

  /**
   * Создает астероид за пределами игровой арены и задает направление к станции.
   * Тип объекта выбирается случайно с учетом вероятностей из конфигурации сложности.
   */
  function spawnAsteroid() {
    if (
      !game ||
      !game.active ||
      paused ||
      game.asteroids.length >= game.config.maxAsteroids
    ) {
      return;
    }

    const arena = $("arena");
    const bounds = arena.getBoundingClientRect();
    const edge = Math.floor(Math.random() * 4);
    let x;
    let y;

    // Объект появляется за одной из четырех сторон арены.
    if (edge === 0) {
      x = Math.random() * bounds.width;
      y = -25;
    } else if (edge === 1) {
      x = bounds.width + 25;
      y = Math.random() * bounds.height;
    } else if (edge === 2) {
      x = Math.random() * bounds.width;
      y = bounds.height + 25;
    } else {
      x = -25;
      y = Math.random() * bounds.height;
    }

    const isBonus = Math.random() < game.config.bonusChance;
    const isLarge = !isBonus && Math.random() < game.config.bigChance;

    const element = document.createElement("button");
    element.type = "button";
    element.className = "asteroid";

    if (isBonus) {
      element.classList.add("bonus");
    } else if (isLarge) {
      element.classList.add("large");
    }

    // Внутри астероида нет текстовых символов или чисел: тип различается формой и цветом.
    element.setAttribute(
      "aria-label",
      isBonus
        ? "Бонусный астероид — повышенная награда"
        : isLarge
          ? "Крупный астероид — требуется два попадания"
          : "Обычный астероид — требуется одно попадание"
    );
    element.textContent = "";

    const asteroid = {
      id: Math.random().toString(36).slice(2),
      x,
      y,
      hp: isLarge ? 2 : 1,
      bonus: isBonus,
      large: isLarge,
      element,
      speed: game.config.speed * (
        isBonus ? 0.78 : isLarge ? 0.55 : 0.8 + Math.random() * 0.5
      ),
      alive: true
    };

    element.style.left = `${x}px`;
    element.style.top = `${y}px`;

    // pointerdown одинаково поддерживает мышь, стилус и сенсорный экран.
    element.addEventListener("pointerdown", (event) => {
      event.preventDefault();

      if (game && game.active && !paused) {
        fireAt(asteroid);
      }
    });

    arena.appendChild(element);
    game.asteroids.push(asteroid);
  }

  /** Создает ракету-перехватчик, которая летит от станции к выбранному астероиду. */
  function fireAt(target) {
    if (!target.alive || !game || !game.active) {
      return;
    }

    const stationBounds = $("station").getBoundingClientRect();
    const arenaBounds = $("arena").getBoundingClientRect();

    const startX = stationBounds.left + stationBounds.width / 2 - arenaBounds.left;
    const startY = stationBounds.top + stationBounds.height / 2 - arenaBounds.top;
    const deltaX = target.x - startX;
    const deltaY = target.y - startY;
    const distance = Math.max(1, Math.hypot(deltaX, deltaY));

    const shotElement = document.createElement("div");
    shotElement.className = "shot";
    $("arena").appendChild(shotElement);

    game.shots.push({
      x: startX,
      y: startY,
      target,
      element: shotElement,
      vx: (deltaX / distance) * 9,
      vy: (deltaY / distance) * 9
    });
  }

  /**
   * Обрабатывает попадание ракеты по астероиду.
   * Крупный астероид выдерживает первое попадание и получает визуальный признак повреждения.
   */
  function destroyAsteroid(asteroid) {
    if (!asteroid.alive) {
      return;
    }

    asteroid.hp -= 1;

    if (asteroid.hp > 0) {
      asteroid.element.classList.add("damaged");
      showFeedback("Еще одно попадание!");
      return;
    }

    asteroid.alive = false;
    asteroid.element.remove();
    game.destroyed += 1;
    game.combo += 1;
    game.maxCombo = Math.max(game.maxCombo, game.combo);

    // Базовая награда зависит от типа астероида.
    let award = asteroid.bonus ? 300 : asteroid.large ? 200 : 100;

    // Комбо поощряет серию попаданий без пропуска целей.
    if (game.combo === 2) {
      award += 10;
    } else if (game.combo === 3) {
      award += 20;
    } else if (game.combo >= 5 && game.combo % 5 === 0) {
      award += 50;
    }

    const finalAward = Math.round(award * game.config.multiplier);
    game.score += finalAward;

    showFeedback(
      asteroid.bonus
        ? `Бонус! +${finalAward}`
        : `Уничтожен! +${finalAward}`
    );

    updateGameHud();
  }

  /** Показывает временную надпись о попадании, бонусе или повреждении станции. */
  function showFeedback(message) {
    const element = $("feedback");
    element.textContent = message;

    element.animate(
      [
        { opacity: 1, transform: "translate(-50%, 0)" },
        { opacity: 0, transform: "translate(-50%, -12px)" }
      ],
      { duration: 900, easing: "ease-out" }
    );

    setTimeout(() => {
      if (element.textContent === message) {
        element.textContent = "";
      }
    }, 850);
  }

  // --------------------------------------------------------------------------
  // 7. ОБНОВЛЕНИЕ ИГРОВОГО ИНТЕРФЕЙСА И АНИМАЦИЯ
  // --------------------------------------------------------------------------

  /**
   * Обновляет числовые показатели и полосы состояния станции/времени.
   * Шкала времени уменьшается пропорционально оставшемуся времени раунда.
   */
  function updateGameHud() {
    if (!game) {
      return;
    }

    if (game.sector === 2 || game.sector === 3) {
      $("score-value").textContent = game.score.toLocaleString("ru-RU");
      $("time-value").textContent = game.time;
      $("combo-value").textContent = `×${game.combo}`;
      $("destroyed-value").textContent = game.tasksDone;
      const timePercent = Math.max(0, (game.time / game.taskTime) * 100);
      $("time-fill").style.width = `${timePercent}%`;
      $("time-label").textContent = `${game.time} / ${game.taskTime} сек. · задание ${Math.min(game.tasksDone + 1, game.tasksTotal)} из ${game.tasksTotal}`;
      $("time-fill").classList.toggle("time-critical", timePercent <= 25);
      if (game.sector === 2) {
        $("orbit-progress").textContent = `${game.tasksDone} / ${game.tasksTotal}`;
        $("orbit-successes").textContent = String(game.successes);
      } else {
        $("route-progress").textContent = `${game.tasksDone} / ${game.tasksTotal}`;
        $("route-successes").textContent = String(game.successes);
      }
      return;
    }

    $("score-value").textContent = game.score.toLocaleString("ru-RU");
    $("time-value").textContent = game.time;
    $("combo-value").textContent = `×${game.combo}`;
    $("destroyed-value").textContent = game.destroyed;

    const healthPercent = Math.max(0, (game.hp / game.hpMax) * 100);
    const timePercent = Math.max(0, (game.time / roundDuration) * 100);

    $("health-fill").style.width = `${healthPercent}%`;
    $("health-label").textContent = `${Math.max(0, game.hp)} / ${game.hpMax}`;
    $("time-fill").style.width = `${timePercent}%`;
    $("time-label").textContent = `${game.time} / ${roundDuration} сек.`;

    if (game.hp <= 2) {
      $("health-fill").style.background = "linear-gradient(90deg, #ff657d, #ffb46e)";
      $("station").classList.add("station-damaged");
    } else {
      $("health-fill").style.background = "linear-gradient(90deg, #53e6b0, #62f0ff)";
      $("station").classList.remove("station-damaged");
    }

    if (timePercent <= 25) {
      $("time-fill").classList.add("time-critical");
    } else {
      $("time-fill").classList.remove("time-critical");
    }
  }

  /**
   * Один кадр игрового цикла.
   * Перемещает астероиды к центру, проверяет столкновения со станцией,
   * перемещает ракеты и проверяет момент их попадания в выбранные цели.
   */
  function gameFrame() {
    if (!game || !game.active) {
      return;
    }

    if (!paused) {
      const arenaBounds = $("arena").getBoundingClientRect();
      const centerX = arenaBounds.width / 2;
      const centerY = arenaBounds.height / 2;

      // Астероиды летят к центру арены, где расположена станция.
      game.asteroids.forEach((asteroid) => {
        if (!asteroid.alive) {
          return;
        }

        const deltaX = centerX - asteroid.x;
        const deltaY = centerY - asteroid.y;
        const distance = Math.hypot(deltaX, deltaY) || 1;

        asteroid.x += (deltaX / distance) * asteroid.speed;
        asteroid.y += (deltaY / distance) * asteroid.speed;
        asteroid.element.style.left = `${asteroid.x}px`;
        asteroid.element.style.top = `${asteroid.y}px`;

        // При достижении критического радиуса астероид повреждает станцию.
        if (distance < 48) {
          asteroid.alive = false;
          asteroid.element.remove();
          game.hp -= 1;
          game.hits += 1;
          game.combo = 0;
          game.score = Math.max(
            0,
            game.score - Math.round(100 * game.config.multiplier)
          );

          $("station").style.opacity = String(
            Math.max(0.35, game.hp / game.hpMax)
          );

          showFeedback("Станция повреждена! −100");
          updateGameHud();

          if (game.hp <= 0) {
            finishSector(false, "Станция разрушена. Попробуй другую тактику.");
          }
        }
      });

      // Ракета удаляется, если ее цель уже уничтожена другим снарядом.
      game.shots = game.shots.filter((shot) => {
        if (!shot.target.alive) {
          shot.element.remove();
          return false;
        }

        shot.x += shot.vx;
        shot.y += shot.vy;
        shot.element.style.left = `${shot.x}px`;
        shot.element.style.top = `${shot.y}px`;

        // При сближении ракеты с целью засчитываем попадание.
        if (Math.hypot(shot.x - shot.target.x, shot.y - shot.target.y) < 14) {
          shot.element.remove();
          destroyAsteroid(shot.target);
          return false;
        }

        return true;
      });

      // Удаляем из массива уже уничтоженные или столкнувшиеся со станцией объекты.
      game.asteroids = game.asteroids.filter((asteroid) => asteroid.alive);
    }

    // Следующий кадр планируется и во время паузы: это упрощает возобновление.
    gameLoopId = requestAnimationFrame(gameFrame);
  }

  // --------------------------------------------------------------------------
  // 8. ПАУЗА И ЗАВЕРШЕНИЕ ПОПЫТКИ
  // --------------------------------------------------------------------------

  /** Приостанавливает движение объектов и таймер, затем показывает окно паузы. */
  function pauseGame() {
    if (!game || !game.active) {
      return;
    }

    paused = true;
    $("pause-overlay").classList.remove("hidden");
  }

  /** Скрывает окно паузы и продолжает игровой процесс. */
  function resumeGame() {
    if (!game || !game.active) {
      return;
    }

    paused = false;
    $("pause-overlay").classList.add("hidden");
  }

  /** Завершает текущую попытку без начисления результата и возвращает в меню. */
  function exitToMenu() {
    if (game && game.active) {
      game.active = false;
      clearGameTimers();
    }

    paused = false;
    $("pause-overlay").classList.add("hidden");
    showScreen("menu-screen");
    updateMenu();
  }

  /**
   * Завершает раунд, сохраняет статистику пилота и показывает экран результатов.
   * Успешное завершение текущего сектора отмечается отдельно от простого запуска.
   */
  function finishSector(success, message) {
    if (!game || !game.active || !currentPilot) {
      return;
    }

    game.active = false;
    clearGameTimers();

    const pilot = currentPilot;
    normalizePilotData(pilot);

    pilot.sector1Runs += 1;
    pilot.games += 1;
    pilot.score += game.score;
    pilot.bestScore = Math.max(pilot.bestScore, game.score);
    pilot.sector1Best = Math.max(pilot.sector1Best, game.score);

    if (success) {
      pilot.sector1Wins += 1;
      pilot.wins += 1;
      pilot.sector1Cleared = true;
    }

    persistData();

    $("result-kicker").textContent = success ? "Волна отбита" : "Миссия провалена";
    $("result-title").textContent = success ? "Сектор завершен" : "Станция потеряна";
    $("result-score").textContent = game.score.toLocaleString("ru-RU");
    $("result-message").textContent = message;
    $("result-destroyed-label").textContent = "Астероидов уничтожено";
    $("result-hits-label").textContent = "Попаданий по станции";
    $("result-destroyed").textContent = game.destroyed;
    $("result-hits").textContent = game.hits;
    $("result-combo").textContent = game.maxCombo;
    $("result-difficulty").textContent = difficultyNames[game.difficulty] || game.config.label;

    $("reward-fact").classList.add("hidden");

    if (success) {
      unlockRandomFact();
      persistData();
    }

    showScreen("result-screen");
  }

  /** Повторяет сектор с тем же уровнем сложности, но с новой генерацией объектов. */
  function retry() {
    if (lastPlayedSector === 3) {
      startSector3();
    } else if (lastPlayedSector === 2) {
      startSector2();
    } else {
      startSector1();
    }
  }

  // --------------------------------------------------------------------------
  // 9. КОЛЛЕКЦИЯ АСТРОНОМИЧЕСКИХ ФАКТОВ
  // --------------------------------------------------------------------------

  /** Выбирает случайный еще не открытый факт и добавляет его в профиль пилота. */
  function unlockRandomFact() {
    const unlocked = new Set(currentPilot.unlockedFacts);
    let availableFacts = facts
      .map((fact, index) => index)
      .filter((index) => !unlocked.has(index));

    // Когда вся коллекция открыта, цикл начинается заново.
    if (availableFacts.length === 0) {
      currentPilot.unlockedFacts = [];
      availableFacts = facts.map((fact, index) => index);
    }

    const selectedIndex = availableFacts[
      Math.floor(Math.random() * availableFacts.length)
    ];

    currentPilot.unlockedFacts.push(selectedIndex);
    data.factIds = currentPilot.unlockedFacts;

    const fact = facts[selectedIndex];
    $("reward-icon").textContent = fact.icon;
    $("reward-title").textContent = fact.title;
    $("reward-text").textContent = fact.text;
    $("reward-fact").classList.remove("hidden");
  }

  /** Формирует сетку фактов; закрытые карточки отображаются как неизвестные. */
  function openFacts() {
    const unlocked = new Set(currentPilot ? currentPilot.unlockedFacts : []);
    const grid = $("facts-grid");
    grid.innerHTML = "";

    facts.forEach((fact, index) => {
      const isUnlocked = unlocked.has(index);
      const card = document.createElement("article");
      card.className = `panel fact-mini${isUnlocked ? "" : " locked"}`;

      const icon = document.createElement("div");
      icon.className = "sector-icon";
      icon.textContent = isUnlocked ? fact.icon : "🔒";

      const title = document.createElement("h3");
      title.textContent = isUnlocked ? fact.title : "Неизвестный факт";

      const description = document.createElement("p");
      description.textContent = isUnlocked
        ? fact.text
        : "Открой этот факт, успешно завершив сектор.";

      card.append(icon, title, description);
      grid.appendChild(card);
    });

    showScreen("facts-screen");
  }

  // --------------------------------------------------------------------------
  // 10. РЕЙТИНГ ПИЛОТОВ ПО ОТДЕЛЬНЫМ СЕКТОРАМ
  // --------------------------------------------------------------------------

  /** Возвращает человекочитаемое название сектора для заголовка рейтинга. */
  function getSectorTitle(sector) {
    const titles = {
      1: "Защита станции",
      2: "Орбитальный контроль",
      3: "Космическая трасса"
    };

    return titles[sector] || "Неизвестный сектор";
  }

  /** Возвращает название поля рекорда для конкретного сектора. */
  function getSectorBestField(sector) {
    return `sector${sector}Best`;
  }

  /**
   * Строит рейтинг по лучшему результату выбранного сектора.
   * Результаты разных секторов не суммируются и не сравниваются между собой.
   * Если в секторе пока нет результатов, пилоты с нулевым результатом
   * не выводятся в списке — вместо этого показывается поясняющее сообщение.
   */
  function renderRating() {
    const field = getSectorBestField(ratingSector);
    const rows = Object.values(data.pilots)
      .map((pilot) => {
        normalizePilotData(pilot);
        return pilot;
      })
      .filter((pilot) => pilot[field] > 0)
      .sort((first, second) => second[field] - first[field]);

    $("rating-sector-label").textContent =
      `Рейтинг сектора ${ratingSector} · ${getSectorTitle(ratingSector)}`;

    root.querySelectorAll("[data-rating-sector]").forEach((button) => {
      button.classList.toggle(
        "selected",
        Number(button.dataset.ratingSector) === ratingSector
      );
    });

    const list = $("rating-list");
    list.innerHTML = "";

    if (rows.length === 0) {
      const emptyMessage = document.createElement("p");
      emptyMessage.textContent = "В этом секторе пока нет сохраненных результатов.";
      list.appendChild(emptyMessage);
      return;
    }

    rows.forEach((pilot, index) => {
      const row = document.createElement("div");
      row.className = "rating-row";

      const playerName = document.createElement("span");
      playerName.textContent = `${index + 1}. ${pilot.name}`;

      const playerScore = document.createElement("strong");
      playerScore.textContent = `${pilot[field].toLocaleString("ru-RU")} очков`;

      row.append(playerName, playerScore);
      list.appendChild(row);
    });
  }

  /** Открывает рейтинг и сразу показывает последний выбранный сектор. */
  function openRating() {
    renderRating();
    showScreen("rating-screen");
  }

  /** Переключает рейтинг на сектор, выбранный пользователем. */
  function selectRatingSector(sector) {
    const parsedSector = Number(sector);

    if (![1, 2, 3].includes(parsedSector)) {
      return;
    }

    ratingSector = parsedSector;
    renderRating();
  }

  // --------------------------------------------------------------------------
  // 11. ПРИВЯЗКА ОБРАБОТЧИКОВ СОБЫТИЙ
  // --------------------------------------------------------------------------

  // Авторизация по кнопке или клавише Enter в поле позывного.
  $("login-button").addEventListener("click", login);
  $("pilot-name").addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      login();
    }
  });

  // Нажатие на плашку имени открывает меню управления профилем.
  $("player-chip").addEventListener("click", openProfileModal);
  $("modal-switch-player").addEventListener("click", switchPilot);
  $("modal-cancel").addEventListener("click", closeProfileModal);

  // Выход из экрана смены пилота по кнопке «Назад» возвращает старый профиль.
  $("header-back").addEventListener("click", backToPreviousProfile);

  // Навигация из верхней панели.
  $("open-rating").addEventListener("click", openRating);
  $("open-facts").addEventListener("click", openFacts);

  // Вход в сектор открывает окно выбора сложности; запуск выполняется отдельно.
  $("play-sector1").addEventListener("click", () => {
    selectedSector = 1;
    openDifficultyModal();
  });
  $("play-sector2").addEventListener("click", () => {
    if (!currentPilot || !currentPilot.sector1Cleared) return;
    selectedSector = 2;
    openDifficultyModal();
  });
  $("orbit-brake").addEventListener("click", brakeOrbitShip);
  $("play-sector3").addEventListener("click", () => {
    if (!currentPilot || !currentPilot.sector2Cleared) return;
    selectedSector = 3;
    openDifficultyModal();
  });
  $("route-svg").addEventListener("pointerdown", beginRouteDrawing);
  $("route-svg").addEventListener("pointermove", moveRouteDrawing);
  $("route-svg").addEventListener("pointerup", endRouteDrawing);
  $("route-svg").addEventListener("pointercancel", endRouteDrawing);
  $("route-launch").addEventListener("click", launchRoute);
  $("route-clear").addEventListener("click", clearRouteDrawing);
  $("confirm-difficulty").addEventListener("click", confirmDifficulty);
  $("cancel-difficulty").addEventListener("click", closeDifficultyModal);
  $("difficulty-picker").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-difficulty]");

    if (button) {
      setDifficulty(button.dataset.difficulty);
    }
  });

  // Игровая пауза вынесена в общую верхнюю панель слева от имени пилота.
  $("pause-button").addEventListener("click", pauseGame);
  $("resume-button").addEventListener("click", resumeGame);
  $("pause-exit").addEventListener("click", exitToMenu);

  // Действия на экране результатов.
  $("continue-button").addEventListener("click", () => {
    showScreen("menu-screen");
    updateMenu();
  });
  $("retry-button").addEventListener("click", retry);

  // Переключение вкладок рейтинга без повторной загрузки экрана.
  $("rating-sector-picker").addEventListener("click", (event) => {
    const button = event.target.closest("button[data-rating-sector]");

    if (button) {
      selectRatingSector(button.dataset.ratingSector);
    }
  });

  // Escape закрывает модальные окна в приоритетном порядке или переключает паузу.
  document.addEventListener("keydown", (event) => {
    if (event.code === "Space" && game && game.active && game.sector === 2 && !paused) {
      const tagName = event.target && event.target.tagName;
      if (tagName !== "INPUT" && tagName !== "TEXTAREA" && tagName !== "BUTTON") {
        event.preventDefault();
        brakeOrbitShip();
      }
      return;
    }

    if (event.key !== "Escape") {
      return;
    }

    if (!$("profile-modal").classList.contains("hidden")) {
      closeProfileModal();
      return;
    }

    if (!$("difficulty-modal").classList.contains("hidden")) {
      closeDifficultyModal();
      return;
    }

    if (!$("game-screen").classList.contains("hidden")) {
      if (paused) {
        resumeGame();
      } else {
        pauseGame();
      }
    }
  });

  // При загрузке страницы гарантируем корректное состояние верхней панели.
  showScreen("start-screen");
})();
