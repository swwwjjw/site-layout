/*
 * Игровая логика приложения «Космический навигатор».
 *
 * Структура файла:
 * 1. Общие функции, которые используются обоими секторами.
 * 2. Логика сектора «Защита станции».
 * 3. Логика сектора «Ловкий пилот».
 * 4. Запуск, остановка и управление игровыми режимами.
 *
 * Общие механики (например, астероиды и таймер) описаны один раз.
 * Правила конкретного сектора остаются в его собственном разделе.
 */
(function () {
  "use strict";

  // Общие данные раунда: выбранный режим, состояние игры и идентификатор кадра.
  let activeSector = null;
  let isRunning = false;
  let isPaused = false;
  let animationId = null;

  // Время последнего кадра и длительность уже прошедшей части раунда.
  let lastFrameTime = 0;
  let elapsedTime = 0;
  let spawnTime = 0;

  // Общий счёт и количество попаданий по ракете в первом режиме.
  let score = 0;
  let rocketHits = 0;
  let rocketX = 0;
  let rocketY = 0;
  let rocketTargetX = 0;
  let rocketTargetY = 0;
  let asteroidList = [];
  let currentConfig = null;
  let rocketElement = null;

  // Данные второго режима. Переменные сгруппированы отдельно от состояния защиты станции,
  // чтобы было проще понять, какие объекты и счётчики относятся к «Ловкому пилоту».
  let pilotElement = null;
  let pilotX = 0;
  let pilotY = 0;
  let pilotTargetX = 0;
  let pilotTargetY = 0;
  let pilotChargers = [];
  let pilotPlanets = [];
  let pilotCollected = 0;
  let pilotLives = 0;

  // Состояние третьего сектора: корабль движется по одной круговой орбите вокруг планеты.
  let dropShip = null;
  let dropTargetSector = null;
  let dropOrbit = null;
  let dropPlanet = null;
  let dropCenterX = 0;
  let dropCenterY = 0;
  let dropOrbitRadius = 0;
  let dropShipAngle = -Math.PI / 2;
  let dropTargetAngle = 0;
  let dropRound = 0;
  let dropLives = 3;

  // Часто используемые элементы интерфейса сохраняем один раз.
  // Так код не ищет один и тот же элемент в HTML при каждом игровом кадре.
  const ui = {
    score: document.getElementById("score-value"),
    timer: document.getElementById("timer-value"),
    pauseButton: document.getElementById("pause-game"),
    resultTitle: document.getElementById("result-title"),
    resultDescription: document.getElementById("result-description"),
    resultScore: document.getElementById("result-score"),
    lives: document.getElementById("lives-value"),
    progress: document.getElementById("progress-value"),
    gameField: document.getElementById("game-field")
  };


  // Игровое поле одно для обоих режимов, поэтому сохраняем одну общую ссылку.
  const gameField = ui.gameField;

  // ======================================================
  // 1. ОБЩИЕ ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ
  // ======================================================

  // Ограничиваем число заданным диапазоном. Это не позволяет игровым объектам выйти за границы поля.
  function limit(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  // Вычисляем расстояние между двумя точками. Формула используется при движении и проверке столкновений.
  function getDistance(firstX, firstY, secondX, secondY) {
    return Math.hypot(secondX - firstX, secondY - firstY);
  }

  // Выбираем случайную точку за одним из четырёх краёв поля для появления нового астероида.
  function getRandomEdgePosition() {
    const width = gameField.clientWidth;
    const height = gameField.clientHeight;
    const side = Math.floor(Math.random() * 4);

    if (side === 0) return { x: Math.random() * width, y: -15 };
    if (side === 1) return { x: width + 15, y: Math.random() * height };
    if (side === 2) return { x: Math.random() * width, y: height + 15 };
    return { x: -15, y: Math.random() * height };
  }

  // Получаем оставшееся время раунда в целых секундах для отображения в интерфейсе.
  function getRemainingTime() {
    return Math.max(0, Math.ceil(currentConfig.duration - elapsedTime));
  }

  // Устанавливаем координаты HTML-элемента внутри игрового поля в пикселях.
  function setElementPosition(element, x, y) {
    element.style.left = x + "px";
    element.style.top = y + "px";
  }

  // Рассчитываем время между кадрами и обновляем общее время раунда. Большая задержка ограничивается 50 мс.
  function getFrameDelta(timestamp) {
    if (!lastFrameTime) lastFrameTime = timestamp;

    const deltaTime = Math.min(timestamp - lastFrameTime, 50);
    lastFrameTime = timestamp;
    elapsedTime += deltaTime / 1000;

    return deltaTime;
  }

  // Сбрасываем общие счётчики и переводим приложение в состояние нового активного раунда.
  function resetRoundState() {
    isRunning = true;
    isPaused = false;
    elapsedTime = 0;
    score = 0;
    lastFrameTime = 0;
  }

  // Скрываем стартовую подсказку и включаем кнопку паузы после подготовки игрового поля.
  function showActiveGame() {
    ui.pauseButton.disabled = false;
    if (window.SpaceNavigator && window.SpaceNavigator.setGameActive) {
      window.SpaceNavigator.setGameActive(true);
    }
  }

  // Обновляем надпись таймера. Оба режима используют один и тот же формат времени.
  function updateTimer() {
    ui.timer.textContent = getRemainingTime() + " сек.";
  }

  // Обновляем общий счёт, таймер и оставшуюся прочность станции, если запущен первый сектор.
  function updateDefenseInterface() {
    ui.score.textContent = String(score);
    updateTimer();
    ui.lives.textContent = String(currentConfig.maxHits - rocketHits);
    ui.progress.textContent = "—";
  }

  // Удаляем объекты предыдущего раунда и очищаем массивы состояния обоих игровых режимов.
  function clearField() {
    // Все игровые объекты имеют класс своего режима, поэтому удаляем их одним проходом.
    // Это также удаляет астероиды и станцию — отдельно обходить их массивы не нужно.
    if (gameField) {
      gameField.querySelectorAll(".defense-object, .pilot-object, .drop-object")
        .forEach((element) => element.remove());
    }

    asteroidList = [];
    rocketElement = null;
    pilotElement = null;
    pilotChargers = [];
    pilotPlanets = [];

    dropShip = null;
    dropTargetSector = null;
    dropOrbit = null;
    dropPlanet = null;
  }

  // Создаём общий для двух секторов астероид: выбираем сторону появления и подключаем обработчик уничтожения.
  function createAsteroid() {
    const asteroidElement = document.createElement("button");
    asteroidElement.type = "button";
    asteroidElement.className = activeSector === "pilot"
      ? "pilot-object game-asteroid pilot-asteroid"
      : "defense-object game-asteroid defense-asteroid";
    asteroidElement.textContent = "✦";

    // Точка появления выбирается случайно за одной из четырёх сторон поля.
    const position = getRandomEdgePosition();
    const asteroid = {
      element: asteroidElement,
      x: position.x,
      y: position.y,
      removed: false
    };

    setElementPosition(asteroidElement, asteroid.x, asteroid.y);
    gameField.appendChild(asteroidElement);

    // Одинаковое управление: клик мышью или касание уничтожает астероид.
    asteroidElement.addEventListener("pointerdown", (event) => {
      event.preventDefault();
      event.stopPropagation();
      if (!isRunning || isPaused || asteroid.removed) return;

      removeAsteroid(asteroid);

      // За уничтожение начисляются очки по настройке выбранного режима.
      // Название настройки одинаковое в обоих режимах, поэтому начисление очков общее.
      score += currentConfig.pointsPerAsteroid;
      if (activeSector === "pilot") {
        updatePilotInterface();
      } else {
        updateDefenseInterface();
      }
    });

    asteroidList.push(asteroid);
  }

  // Удаляем астероид с поля и из общего массива, чтобы он больше не участвовал в движении и столкновениях.
  function removeAsteroid(asteroid) {
    if (asteroid.removed) return;
    asteroid.removed = true;
    asteroid.element.remove();
    asteroidList = asteroidList.filter((item) => item !== asteroid);
  }

  // Проверяем, пора ли создать следующий астероид.
  // Функцию вызывают оба игровых режима, поэтому интервал появления настраивается одинаково.
  function updateAsteroidSpawn(deltaTime) {
    spawnTime += deltaTime;

    if (spawnTime >= currentConfig.spawnInterval) {
      spawnTime = 0;
      createAsteroid();
    }
  }

  // Двигаем все астероиды к текущей цели и передаём последствия столкновения соответствующему сектору.
  function moveAsteroids(deltaTime) {
    const targetX = activeSector === "pilot" ? pilotX : rocketX;
    const targetY = activeSector === "pilot" ? pilotY : rocketY;

    // Вычисляем скорость астероида с выравниванием относительно длины кадра.
    const speed = currentConfig.asteroidSpeed * (deltaTime / 16.67)

    // Копия массива позволяет безопасно удалять астероиды во время перебора.
    asteroidList.slice().forEach((asteroid) => {
      if (!isRunning) return;

      const dx = targetX - asteroid.x;
      const dy = targetY - asteroid.y;
      const distance = getDistance(asteroid.x, asteroid.y, targetX, targetY) || 1;
      const collisionDistance = activeSector === "pilot" ? 25 : 19;

      if (distance < collisionDistance) {
        removeAsteroid(asteroid);

        if (activeSector === "pilot") {
          // В режиме пилота астероид отнимает жизнь, но не завершает игру сразу.
          pilotLives -= 1;
          score = Math.max(0, score - currentConfig.penalty);
          updatePilotInterface();

          if (pilotLives <= 0) {
            finishRound(false, "Ракета получила слишком много повреждений.");
          }
        } else {
          // В режиме защиты каждое попадание повреждает станцию.
          rocketHits += 1;
          score = Math.max(0, score - currentConfig.penalty);
          updateDefenseInterface();

          if (rocketHits >= currentConfig.maxHits) {
            finishRound(false, "Станция получила слишком много повреждений.");
          }
        }
        return;
      }

      // Каждый кадр заново направляем астероид к движущейся цели.
      asteroid.x += (dx / distance) * speed;
      asteroid.y += (dy / distance) * speed;
      setElementPosition(asteroid.element, asteroid.x, asteroid.y);
    });
  }

  // Завершаем текущий раунд: останавливаем кадры, сохраняем результат, очищаем поле и открываем экран итогов.
  function finishRound(isWin, message) {
    if (!isRunning) return;

    isRunning = false;
    isPaused = false;
    if (animationId !== null) cancelAnimationFrame(animationId);
    animationId = null;

    ui.pauseButton.disabled = true;
    ui.pauseButton.textContent = "Пауза";

    const resultTitle = ui.resultTitle;
    const resultDescription = ui.resultDescription;
    const resultScore = ui.resultScore;

    if (activeSector === "pilot") {
      resultTitle.textContent = isWin ? "Полёт завершён успешно!" : "Миссия провалена";
    } else if (activeSector === "drop") {
      resultTitle.textContent = isWin ? "Посылка доставлена!" : "Миссия провалена";
    } else {
      resultTitle.textContent = isWin ? "Ракета защищена!" : "Миссия провалена";
    }
    resultDescription.textContent = message;
    resultScore.textContent = String(score);

    saveResult(isWin);
    if (window.SpaceNavigator && window.SpaceNavigator.setGameActive) {
      window.SpaceNavigator.setGameActive(false);
    }
    if (gameField) {
      gameField.removeEventListener("pointermove", handlePilotPointerMove);
      gameField.removeEventListener("pointerdown", handlePilotPointerMove);
    }
    document.removeEventListener("keydown", handleDropKeyDown);
    gameField.removeEventListener("pointerdown", handleDropPointerDown);
    clearField();

    if (window.SpaceNavigator) window.SpaceNavigator.showScreen("results");
  }

  // Обновляем общую статистику пилота и историю прохождения выбранного сектора в LocalStorage.
  function saveResult(isWin) {
    if (!window.SpaceNavigator || !window.SpaceStorage) return;

    const pilot = window.SpaceNavigator.getCurrentPilot();
    if (!pilot) return;

    pilot.gamesPlayed += 1;
    pilot.totalScore += score;
    pilot.bestScore = Math.max(pilot.bestScore, score);
    if (isWin) pilot.gamesWon += 1;

    const sectorStats = pilot.sectors[activeSector];
    sectorStats.completed += 1;
    sectorStats.bestScore = Math.max(sectorStats.bestScore, score);

    let earnedFact = null;
    if (isWin && Array.isArray(window.SpaceFacts) && window.SpaceFacts.length) {
      if (!Array.isArray(pilot.facts)) pilot.facts = [];
      let availableFacts = window.SpaceFacts.filter((fact) => !pilot.facts.includes(fact.id));
      // После получения всей коллекции начинаем новый круг без повторов внутри набора.
      if (!availableFacts.length) {
        pilot.facts = [];
        availableFacts = window.SpaceFacts.slice();
      }
      earnedFact = availableFacts[Math.floor(Math.random() * availableFacts.length)];
      if (earnedFact) pilot.facts.push(earnedFact.id);
    }

    pilot.history.push({
      sector: activeSector,
      difficulty: window.SpaceNavigator.getCurrentDifficulty(),
      score,
      won: isWin,
      date: new Date().toISOString()
    });

    window.SpaceStorage.saveProfile(pilot);
    if (earnedFact) {
      ui.resultDescription.textContent += " Новый факт: " + earnedFact.text;
    }
    if (window.SpaceNavigator.renderFacts) window.SpaceNavigator.renderFacts();
    if (window.SpaceNavigator.updatePilotInterface) {
      window.SpaceNavigator.updatePilotInterface();
    }
  }
  // ======================================================
  // 2. СЕКТОР 1 — «ЗАЩИТА СТАНЦИИ»
  // ======================================================
  // В этом разделе находятся объекты и правила первого сектора.

  // Создаём ракету, которую игрок должен защищать в первом секторе.
  function createStation() {
    rocketElement = document.createElement("div");
    rocketElement.className = "defense-object pilot-object pilot-rocket defense-rocket";
    gameField.appendChild(rocketElement);
  }

  // Выбираем следующую случайную точку, к которой станция будет плавно перемещаться.
  function chooseStationTarget() {
    const margin = 30;
    const fieldWidth = gameField.clientWidth;
    const fieldHeight = gameField.clientHeight;

    rocketTargetX = margin + Math.random() * Math.max(0, fieldWidth - margin * 2);
    rocketTargetY = margin + Math.random() * Math.max(0, fieldHeight - margin * 2);
  }

  // Перемещаем станцию к выбранной точке с постоянной скоростью и удерживаем её внутри игрового поля.
  function moveStation(deltaTime) {
    const fieldWidth = gameField.clientWidth;
    const fieldHeight = gameField.clientHeight;
    const margin = 20;
    const movementSpeed = 85;
    const dx = rocketTargetX - rocketX;
    const dy = rocketTargetY - rocketY;
    const distance = getDistance(rocketX, rocketY, rocketTargetX, rocketTargetY);
    const step = movementSpeed * (deltaTime / 1000);

    if (distance <= step || distance < 1) {
      rocketX = rocketTargetX;
      rocketY = rocketTargetY;
      chooseStationTarget();
    } else {
      rocketX += (dx / distance) * step;
      rocketY += (dy / distance) * step;
    }

    // При изменении размера окна координаты остаются внутри видимой области.
    rocketX = limit(rocketX, margin, Math.max(margin, fieldWidth - margin));
    rocketY = limit(rocketY, margin, Math.max(margin, fieldHeight - margin));

    setElementPosition(rocketElement, rocketX, rocketY);
  }

  // Игровой цикл первого сектора: движение станции, появление астероидов, столкновения и проверка таймера.
  function defenseGameLoop(timestamp) {
    if (!isRunning || isPaused) return;

    const deltaTime = getFrameDelta(timestamp);

    moveStation(deltaTime);
    updateAsteroidSpawn(deltaTime);

    moveAsteroids(deltaTime);
    updateDefenseInterface();

    if (isRunning && elapsedTime >= currentConfig.duration) {
      finishRound(true, "Время вышло. Станция сохранила работоспособность.");
      return;
    }

    if (isRunning) animationId = requestAnimationFrame(defenseGameLoop);
  }
  // ======================================================
  // 3. СЕКТОР 2 — «ЛОВКИЙ ПИЛОТ»
  // ======================================================
  // Здесь находятся ракета, Солнечная система, звёзды и правила второго сектора.

  // Создаём ракету и задаём её начальное положение; подключаем управление указателем.
  function createPilotRocket() {
    pilotElement = document.createElement("div");
    pilotElement.className = "pilot-object pilot-rocket";
    gameField.appendChild(pilotElement);

    pilotX = 28;
    pilotY = Math.max(28, gameField.clientHeight - 28);
    pilotTargetX = pilotX;
    pilotTargetY = pilotY;
    updatePilotRocketPosition();

    // Ракета следует за указателем мыши или пальцем внутри игрового поля.
    gameField.addEventListener("pointermove", handlePilotPointerMove);
    gameField.addEventListener("pointerdown", handlePilotPointerMove);
  }

  // Переводим положение мыши или пальца в целевые координаты ракеты внутри игрового поля.
  function handlePilotPointerMove(event) {
    if (!isRunning || isPaused || activeSector !== "pilot") return;

    const fieldRect = gameField.getBoundingClientRect();
    const margin = 18;
    pilotTargetX = limit(event.clientX - fieldRect.left, margin, fieldRect.width - margin);
    pilotTargetY = limit(event.clientY - fieldRect.top, margin, fieldRect.height - margin);
  }

  // Переносим ракету в её текущие координаты на игровом поле.
  function updatePilotRocketPosition() {
    if (!pilotElement) return;
    setElementPosition(pilotElement, pilotX, pilotY);
  }

  // Один раз размещаем все звёзды в начале раунда; после сбора новые звёзды не создаются.
  function createPilotChargers() {
    const margin = 25;
    const fieldWidth = gameField.clientWidth;
    const fieldHeight = gameField.clientHeight;
    const placedPositions = [];

    for (let index = 0; index < currentConfig.targetChargers; index += 1) {
      let x = 0;
      let y = 0;
      let attempts = 0;

      // Стараемся не размещать батарейки слишком близко друг к другу и к ракете.
      do {
        x = margin + Math.random() * Math.max(0, fieldWidth - margin * 2);
        y = margin + Math.random() * Math.max(0, fieldHeight - margin * 2);
        attempts += 1;
      } while (
        attempts < 20 &&
        (getDistance(x, y, pilotX, pilotY) < 55 ||
          placedPositions.some((position) => getDistance(x, y, position.x, position.y) < 32))
      );

      const charger = document.createElement("div");
      charger.className = "pilot-object pilot-charger";
      setElementPosition(charger, x, y);
      gameField.appendChild(charger);

      placedPositions.push({ x, y });
      pilotChargers.push({ element: charger, x, y });
    }
  }

  // Создаём Солнце, орбиты и планеты согласно настройкам выбранной сложности.
  function createPilotSolarSystem() {
    const centerX = gameField.clientWidth / 2;
    const centerY = gameField.clientHeight / 2;
    const smallestSide = Math.min(gameField.clientWidth, gameField.clientHeight);

    const sunElement = document.createElement("div");
    sunElement.className = "pilot-object pilot-sun";
    setElementPosition(sunElement, centerX, centerY);
    gameField.appendChild(sunElement);

    currentConfig.planets.forEach((planetConfig, index) => {
      const orbitRadius = smallestSide * planetConfig.orbit;
      const orbitElement = document.createElement("div");
      orbitElement.className = "pilot-object pilot-orbit";
      setElementPosition(orbitElement, centerX, centerY);
      orbitElement.style.width = orbitRadius * 2 + "px";
      orbitElement.style.height = orbitRadius * 2 + "px";
      gameField.appendChild(orbitElement);

      const planetElement = document.createElement("div");
      planetElement.className = "pilot-object pilot-planet " + planetConfig.className;
      planetElement.style.width = planetConfig.size + "px";
      planetElement.style.height = planetConfig.size + "px";
      gameField.appendChild(planetElement);

      pilotPlanets.push({
        element: planetElement,
        centerX,
        centerY,
        radius: orbitRadius,
        angle: (Math.PI * 2 * index) / currentConfig.planets.length,
        speed: planetConfig.speed,
        size: planetConfig.size
      });
    });

    updatePilotPlanets(0);
  }

  // Обновляем углы вращения планет и вычисляем их новые координаты на круговых орбитах.
  function updatePilotPlanets(deltaTime) {
    pilotPlanets.forEach((planet) => {
      planet.angle += planet.speed * (deltaTime / 1000);
      const x = planet.centerX + Math.cos(planet.angle) * planet.radius;
      const y = planet.centerY + Math.sin(planet.angle) * planet.radius;

      planet.x = x;
      planet.y = y;
      setElementPosition(planet.element, x, y);
    });
  }

  // Проверяем, находится ли ракета достаточно близко к объекту, чтобы считать это столкновением или сбором.
  function isPilotCollision(x, y, radius) {
    return getDistance(pilotX, pilotY, x, y) < radius;
  }

  // Обновляем второй сектор: движение ракеты и планет, сбор звёзд, астероиды.
  function updatePilotMode(deltaTime) {
    const seconds = deltaTime / 1000;
    const fieldWidth = gameField.clientWidth;
    const fieldHeight = gameField.clientHeight;

    // Ракета плавно следует за указателем.
    const followSpeed = Math.min(1, seconds * 8);
    pilotX += (pilotTargetX - pilotX) * followSpeed;
    pilotY += (pilotTargetY - pilotY) * followSpeed;
    pilotX = limit(pilotX, 18, Math.max(18, fieldWidth - 18));
    pilotY = limit(pilotY, 18, Math.max(18, fieldHeight - 18));
    updatePilotRocketPosition();

    // Планеты постоянно вращаются вокруг Солнца.
    updatePilotPlanets(deltaTime);

    // Столкновение с планетой немедленно завершает игру поражением.
    for (const planet of pilotPlanets) {
      if (isPilotCollision(planet.x, planet.y, 18 + planet.size / 2)) {
        finishRound(false, "Ракета столкнулась с планетой.");
        return;
      }
    }

    // Батарейки остаются на своих местах до тех пор, пока игрок их не соберёт.
    pilotChargers = pilotChargers.filter((charger) => {
      if (!isPilotCollision(charger.x, charger.y, 22)) return true;

      charger.element.remove();
      pilotCollected += 1;
      score += currentConfig.pointsPerCharger;
      updatePilotInterface();

      if (pilotCollected >= currentConfig.targetChargers) {
        finishRound(true, "Все батарейки собраны. Отличная работа, пилот!");
      }
      return false;
    });

    if (!isRunning) return;

    // Используем ту же функцию появления астероидов, что и в первом секторе.
    updateAsteroidSpawn(deltaTime);

    // Движение и столкновения астероидов обрабатывает общая функция первого сектора.
    moveAsteroids(deltaTime);
    if (!isRunning) return;
  }

  // Показываем счёт со звёздами, оставшееся время и количество жизней ракеты.
  function updatePilotInterface() {
    ui.score.textContent = String(score);
    updateTimer();
    ui.lives.textContent = String(pilotLives);
    ui.progress.textContent = pilotCollected + "/" + currentConfig.targetChargers;
  }

  // Подготавливаем и запускаем сектор «Ловкий пилот», создавая ракету, планеты и звёзды.
  function startPilotMode(difficulty) {
    if (!window.PilotConfig || !window.PilotConfig[difficulty]) return;

    prepareSector("pilot");
    currentConfig = window.PilotConfig[difficulty];
    resetRoundState();
    pilotCollected = 0;
    pilotLives = currentConfig.lives;
    spawnTime = 0;

    showActiveGame();

    createPilotRocket();
    createPilotSolarSystem();
    createPilotChargers();
    updatePilotInterface();

    animationId = requestAnimationFrame(pilotGameLoop);
  }

  // Игровой цикл второго сектора: обновляет объекты и проверяет победу или поражение по условиям пилота.
  function pilotGameLoop(timestamp) {
    if (!isRunning || isPaused) return;

    const deltaTime = getFrameDelta(timestamp);

    updatePilotMode(deltaTime);
    if (!isRunning) return;
    updatePilotInterface();

    if (elapsedTime >= currentConfig.duration) {
      finishRound(false, "Время вышло. Не удалось собрать все необходимые звёзды.");
      return;
    }

    animationId = requestAnimationFrame(pilotGameLoop);
  }
  // ======================================================
  // 4. СЕКТОР 3 — «СБРОС ПОСЫЛКИ»
  // ======================================================

  // Создаём планету, круговую орбиту, целевой участок и корабль.
  // Для корабля повторно используем класс pilot-rocket, чтобы внешний вид совпадал со вторым сектором.
  function createDropScene() {
    dropCenterX = gameField.clientWidth / 2;
    dropCenterY = gameField.clientHeight / 2;
    dropOrbitRadius = Math.max(45, Math.min(gameField.clientWidth, gameField.clientHeight) / 2 - 38);

    dropOrbit = document.createElement("div");
    dropOrbit.className = "drop-object drop-orbit";
    dropOrbit.style.width = dropOrbitRadius * 2 + "px";
    dropOrbit.style.height = dropOrbitRadius * 2 + "px";
    setElementPosition(dropOrbit, dropCenterX, dropCenterY);
    gameField.appendChild(dropOrbit);

    dropTargetSector = document.createElement("div");
    dropTargetSector.className = "drop-object drop-target-sector";
    dropTargetSector.style.width = dropOrbitRadius * 2 + "px";
    dropTargetSector.style.height = dropOrbitRadius * 2 + "px";
    setElementPosition(dropTargetSector, dropCenterX, dropCenterY);
    gameField.appendChild(dropTargetSector);

    dropPlanet = document.createElement("div");
    dropPlanet.className = "drop-object pilot-object pilot-planet planet-blue drop-planet";
    setElementPosition(dropPlanet, dropCenterX, dropCenterY);
    gameField.appendChild(dropPlanet);

    dropShip = document.createElement("div");
    dropShip.className = "drop-object pilot-object pilot-rocket drop-ship";
    gameField.appendChild(dropShip);

    dropShipAngle = -Math.PI / 2;
    chooseDropTarget();
    updateDropShipPosition();
    updateDropInterface();
  }

  // Выбираем новое положение целевого сектора на той же окружности, по которой летит корабль.
  function chooseDropTarget() {
    dropTargetAngle = Math.random() * Math.PI * 2;
    const angleInDegrees = dropTargetAngle * 180 / Math.PI;
    // CSS conic-gradient отсчитывает угол от верхней точки, поэтому добавляем 90 градусов.
    dropTargetSector.style.setProperty("--target-start-angle", (angleInDegrees + 100) + "deg");
  }

  // Обновляем координаты корабля по формулам окружности: радиус не меняется ни на одном кадре.
  function updateDropShipPosition() {
    if (!dropShip) return;

    const x = dropCenterX + Math.cos(dropShipAngle) * dropOrbitRadius;
    const y = dropCenterY + Math.sin(dropShipAngle) * dropOrbitRadius;
    setElementPosition(dropShip, x, y);

    // Поворачиваем ракету по касательной к орбите, не меняя её общие CSS-стили.
    const rotation = dropShipAngle * 180 / Math.PI + 180;
    dropShip.style.transform = "translate(-50%, -50%) rotate(" + rotation + "deg)";
  }

  // Обновляем счёт, таймер, оставшиеся жизни и номер раунда.
  function updateDropInterface() {
    ui.score.textContent = String(score);
    updateTimer();
    ui.lives.textContent = String(dropLives);
    ui.progress.textContent = dropRound + "/" + currentConfig.targetSectors;
  }

  // Выполняем попытку доставки посылки.
  function handleDropAttempt() {
    if (activeSector !== "drop" || !isRunning || isPaused) return;

    // Учитываем кратчайшую разницу углов, в том числе при переходе через 0 и 2π.
    const angleDifference = Math.atan2(
      Math.sin(dropShipAngle - dropTargetAngle),
      Math.cos(dropShipAngle - dropTargetAngle)
    );
    const isHit = Math.abs(angleDifference) <= 0.20;

    if (isHit) {
      // В прогресс засчитывается только успешная доставка посылки.
      dropRound += 1;
      score += currentConfig.points;
      if (dropRound >= currentConfig.targetSectors) {
        finishRound(true, "Все посылки успешно доставлены на планету!");
        return;
      }
      chooseDropTarget();
    } else {
      // Промах не уменьшает число нужных доставок, но отнимает жизнь и меняет цель.
      dropLives -= 1;          
      score = Math.max(0, score - currentConfig.penalty);
      if (dropLives <= 0) {
        finishRound(false, "Закончились жизни: слишком много неудачных сбросов.");
        return;
      }
      chooseDropTarget();
    }

    updateDropInterface();
  }

  // Управление с компьютера: пробел запускает попытку доставки.
  function handleDropKeyDown(event) {
    if (event.code !== "Space" || activeSector !== "drop" || event.repeat) return;
    event.preventDefault();
    handleDropAttempt();
  }

  // Управление на телефонах и планшетах: касание игрового поля запускает ту же попытку.
  function handleDropPointerDown(event) {
    if (activeSector !== "drop" || event.button !== 0) return;
    event.preventDefault();
    handleDropAttempt();
  }

  // Игровой цикл третьего сектора: корабль вращается с постоянным радиусом, время постепенно убывает.
  function dropGameLoop(timestamp) {
    if (!isRunning || isPaused) return;

    const deltaTime = getFrameDelta(timestamp);
    dropShipAngle += currentConfig.orbitSpeed * (deltaTime / 1000);
    updateDropShipPosition();
    updateDropInterface();

    if (elapsedTime >= currentConfig.duration) {
      finishRound(false, "Время вышло. Не все посылки удалось доставить.");
      return;
    }

    animationId = requestAnimationFrame(dropGameLoop);
  }

  // Запускаем третий сектор и подготавливаем его начальные параметры.
  function startDropMode(difficulty) {
    if (!window.DropConfig || !window.DropConfig[difficulty]) return;

    prepareSector("drop");
    currentConfig = window.DropConfig[difficulty];
    resetRoundState();
    dropRound = 0;
    dropLives = currentConfig.lives;

    showActiveGame();
    createDropScene();
    document.addEventListener("keydown", handleDropKeyDown);
    gameField.addEventListener("pointerdown", handleDropPointerDown);
    animationId = requestAnimationFrame(dropGameLoop);
  }

  // ======================================================
  // 5. ЗАПУСК И УПРАВЛЕНИЕ ИГРОЙ
  // ======================================================
  // Эти функции связывают интерфейс с игровыми режимами и управляют их состоянием.

  // Выполняем общую подготовку поля перед запуском любого сектора и удаляем объекты прошлого раунда.
  function prepareSector(sectorId) {
    if (isRunning) stop();

    activeSector = sectorId;
    gameField.removeEventListener("pointermove", handlePilotPointerMove);
    gameField.removeEventListener("pointerdown", handlePilotPointerMove);
    document.removeEventListener("keydown", handleDropKeyDown);
    gameField.removeEventListener("pointerdown", handleDropPointerDown);
    clearField();

    ui.score.textContent = "0";
    ui.timer.textContent = "—";
    ui.lives.textContent = "—";
    ui.progress.textContent = "—";
    ui.pauseButton.disabled = true;
    ui.pauseButton.textContent = "Пауза";

    const placeholder = ui.placeholder;
    if (placeholder) placeholder.style.display = "none";
  }

  // Проверяем выбранный сектор и сложность, после чего запускаем соответствующий игровой режим.
  function start(sectorId, difficulty) {
    if (sectorId === "pilot") {
      startPilotMode(difficulty);
      return;
    }

    if (sectorId === "drop") {
      startDropMode(difficulty);
      return;
    }

    if (sectorId !== "defense" || !window.DefenseConfig || !window.DefenseConfig[difficulty]) {
      return;
    }

    prepareSector(sectorId);
    currentConfig = window.DefenseConfig[difficulty];
    resetRoundState();
    spawnTime = 0;
    rocketHits = 0;

    showActiveGame();

    ui.lives.textContent = String(currentConfig.maxHits);
    ui.progress.textContent = "—";

    createStation();

    // Начальная позиция и первая цель выбираются случайно.
    rocketX = gameField.clientWidth / 2;
    rocketY = gameField.clientHeight / 2;
    setElementPosition(rocketElement, rocketX, rocketY);
    chooseStationTarget();

    updateDefenseInterface();

    animationId = requestAnimationFrame(defenseGameLoop);
  }

  // Полностью останавливаем текущую игру, отключаем управление и удаляем игровые объекты.
  function stop() {
    isRunning = false;
    isPaused = false;

    if (animationId !== null) cancelAnimationFrame(animationId);
    animationId = null;

    if (gameField) {
      gameField.removeEventListener("pointermove", handlePilotPointerMove);
      gameField.removeEventListener("pointerdown", handlePilotPointerMove);
    }
    document.removeEventListener("keydown", handleDropKeyDown);
    gameField.removeEventListener("pointerdown", handleDropPointerDown);
    clearField();
    ui.pauseButton.disabled = true;
    ui.pauseButton.textContent = "Пауза";
    if (window.SpaceNavigator && window.SpaceNavigator.setGameActive) {
      window.SpaceNavigator.setGameActive(false);
    }
  }

  // Переключаем паузу; при продолжении запускаем правильный игровой цикл с обновлённым временем кадра.
  function togglePause() {
    if (!isRunning) return;

    isPaused = !isPaused;
    ui.pauseButton.textContent = isPaused ? "Продолжить" : "Пауза";

    if (isPaused) {
      if (animationId !== null) cancelAnimationFrame(animationId);
      animationId = null;
    } else {
      lastFrameTime = 0;
      const nextFrame = activeSector === "pilot"
        ? pilotGameLoop
        : activeSector === "drop" ? dropGameLoop : defenseGameLoop;
      animationId = requestAnimationFrame(nextFrame);
    }
  }

  // Публичные методы, которыми пользуется основной интерфейс приложения.
  window.SpaceGame = { prepareSector, start, stop, togglePause };
})();
