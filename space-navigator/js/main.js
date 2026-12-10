/* Главный файл: управление экранами, авторизацией и элементами меню. */
(function () {
  "use strict";

  const sectors = {
    defense: {
      title: "Защита станции",
      description: "Уничтожай астероиды, приближающиеся к ракете. Защити её до окончания таймера. Управление: дважды кликни по астероиду для уничтожения."
    },
    pilot: {
      title: "Ловкий пилот",
      description: "Управляй ракетой, собирай батарейки и избегай столкновений с планетами и астероидами. Управление: управляй ракетой движением курсора."
    },
    drop: {
      title: "Сброс посылки",
      description: "Останови ракету в нужном секторе орбиты, чтобы доставить посылку на планету. Управление: для перемещения по орбитам нажми стрелку влево и стрелку вправо, для сброса посылки - пробел."
    }
  };

  let currentSector = "defense";
  let currentDifficulty = "easy";
  let currentPilot = null;

  const screens = document.querySelectorAll(".screen");
  const sectorButtons = document.querySelectorAll(".sector-button");
  const difficultyButtons = document.querySelectorAll(".difficulty-button");

  // Сохраняем ссылки на элементы, к которым обращаемся несколько раз.
  // Это делает обработчики короче и избавляет от повторного поиска элементов в HTML.
  const ui = {
    pilotNameLabel: document.getElementById("pilot-name-label"),
    profileName: document.getElementById("profile-name"),
    profileScore: document.getElementById("profile-score"),
    profileWins: document.getElementById("profile-wins"),
    profileGames: document.getElementById("profile-games"),
    sectorTitle: document.getElementById("sector-title"),
    playfieldTitle: document.getElementById("playfield-title"),
    sectorDescription: document.getElementById("sector-description"),
    loginForm: document.getElementById("login-form"),
    pilotNameInput: document.getElementById("pilot-name"),
    loginError: document.getElementById("login-error"),
    profileOpen: document.getElementById("profile-open"),
    changePilot: document.getElementById("change-pilot"),
    startGame: document.getElementById("start-game"),
    pauseGame: document.getElementById("pause-game"),
    ratingList: document.getElementById("rating-list"),
    factsList: document.getElementById("facts-list")
  };

  // Переключаем видимые экраны приложения.
  function showScreen(screenName) {
    screens.forEach((screen) => screen.classList.add("is-hidden"));
    const target = document.getElementById(screenName + "-screen");
    if (target) target.classList.remove("is-hidden");
  }

  // Обновляем информацию о пилоте в меню и на экране профиля.
  function updateInterface() {
    if (!currentPilot) return;

    ui.pilotNameLabel.textContent = currentPilot.name;
    ui.profileName.textContent = currentPilot.name;
    ui.profileScore.textContent = currentPilot.totalScore;
    ui.profileWins.textContent = currentPilot.gamesWon;
    ui.profileGames.textContent = currentPilot.gamesPlayed;
  }

  // Обновляем выделение кнопок одного набора: выбранная кнопка получает класс
  // is-selected, остальные кнопки снимают выделение.
  function updateSelectedButtons(buttons, dataName, selectedValue) {
    buttons.forEach((button) => {
      const selected = button.dataset[dataName] === selectedValue;
      button.classList.toggle("is-selected", selected);
    });
  }

  // Выбираем игровой сектор и меняем его описание в главном меню.
  function selectSector(sectorId) {
    if (!sectors[sectorId]) return;
    currentSector = sectorId;

    updateSelectedButtons(sectorButtons, "sector", sectorId);

    ui.sectorTitle.textContent = sectors[sectorId].title;
    ui.playfieldTitle.textContent = sectors[sectorId].title;
    ui.sectorDescription.textContent = sectors[sectorId].description;
    if (window.SpaceGame) window.SpaceGame.prepareSector(sectorId);
  }

  // Выбираем сложность и отмечаем активную кнопку.
  function selectDifficulty(difficulty) {
    currentDifficulty = difficulty;
    updateSelectedButtons(difficultyButtons, "difficulty", difficulty);
  }

  // При отправке формы загружаем существующий профиль или создаём новый.
  ui.loginForm.addEventListener("submit", (event) => {
    event.preventDefault();

    const input = ui.pilotNameInput;
    const error = ui.loginError;
    const name = input.value.trim();

    if (!name) {
      error.textContent = "Введите имя пилота.";
      input.focus();
      return;
    }

    if (!window.SpaceStorage) {
      error.textContent = "Не удалось подключить хранилище профилей. Обновите страницу.";
      return;
    }

    const loginResult = window.SpaceStorage.login(name);
    if (!loginResult.profile) {
      error.textContent = "Не удалось создать профиль. Проверьте введённое имя.";
      input.focus();
      return;
    }

    currentPilot = loginResult.profile;
    error.textContent = "";

    if (!loginResult.saved) {
      error.textContent = "Профиль открыт, но браузер не смог сохранить его данные.";
    }

    updateInterface();
    showScreen("menu");
  });

  sectorButtons.forEach((button) => {
    button.addEventListener("click", () => selectSector(button.dataset.sector));
  });

  difficultyButtons.forEach((button) => {
    button.addEventListener("click", () => selectDifficulty(button.dataset.difficulty));
  });

  // Все кнопки с data-screen переключают на соответствующий экран.
  document.querySelectorAll("[data-screen]").forEach((button) => {
    button.addEventListener("click", () => {
      const destination = button.dataset.screen;
      if (destination === "profile") updateInterface();
      if (destination === "rating") renderRating();
      if (destination === "knowledge") renderFacts();
      showScreen(destination);
    });
  });

  ui.profileOpen.addEventListener("click", () => {
    updateInterface();
    showScreen("profile");
  });

  // Смена пилота возвращает на форму входа, но не удаляет сохранённые профили.
  ui.changePilot.addEventListener("click", () => {
    currentPilot = null;
    ui.pilotNameInput.value = "";
    ui.loginError.textContent = "";
    showScreen("welcome");
  });

  ui.startGame.addEventListener("click", () => {
    if (window.SpaceGame) window.SpaceGame.start(currentSector, currentDifficulty);
  });

  ui.pauseGame.addEventListener("click", () => {
    if (window.SpaceGame) window.SpaceGame.togglePause();
  });

  // Выводим рейтинг из всех сохранённых профилей, включая текущий профиль.
  function renderRating() {
    const profiles = window.SpaceStorage ? window.SpaceStorage.getProfiles() : [];
    const sortedProfiles = window.SpaceRating ? window.SpaceRating.sortProfiles(profiles) : profiles;
    ui.ratingList.replaceChildren();

    if (!sortedProfiles.length) {
      ui.ratingList.className = "empty-state";
      ui.ratingList.textContent = "Пока нет сохранённых результатов.";
      return;
    }

    ui.ratingList.className = "rating-table";

    // Заголовок показывает, из каких показателей складывается общий рейтинг.
    const header = document.createElement("div");
    header.className = "rating-row rating-header";
    ["Место", "Пилот", "Защита", "Ловкий пилот", "Посылка", "Сумма"].forEach((label) => {
      const cell = document.createElement("span");
      cell.textContent = label;
      header.appendChild(cell);
    });
    ui.ratingList.appendChild(header);

    sortedProfiles.forEach((profile, index) => {
      const row = document.createElement("div");
      row.className = "rating-row";

      const place = document.createElement("span");
      place.textContent = (index + 1) + ".";
      const name = document.createElement("span");
      name.textContent = profile.name;

      // Для рейтинга используются личные рекорды, а не сумма всех раундов.
      const defenseScore = document.createElement("span");
      defenseScore.textContent = String(window.SpaceRating.getSectorBestScore(profile, "defense"));
      const pilotScore = document.createElement("span");
      pilotScore.textContent = String(window.SpaceRating.getSectorBestScore(profile, "pilot"));
      const dropScore = document.createElement("span");
      dropScore.textContent = String(window.SpaceRating.getSectorBestScore(profile, "drop"));
      const totalScore = document.createElement("span");
      totalScore.textContent = window.SpaceRating.getRatingScore(profile) + " очков";

      row.append(place, name, defenseScore, pilotScore, dropScore, totalScore);
      ui.ratingList.appendChild(row);
    });
  }

  // Показываем факты, которые текущий пилот уже открыл.
  function renderFacts() {
    const collectedIds = currentPilot && Array.isArray(currentPilot.facts) ? currentPilot.facts : [];
    const facts = Array.isArray(window.SpaceFacts) ? window.SpaceFacts : [];
    const collectedFacts = facts.filter((fact) => collectedIds.includes(fact.id));
    ui.factsList.replaceChildren();

    if (!collectedFacts.length) {
      ui.factsList.className = "empty-state";
      ui.factsList.textContent = "Коллекция пока пуста. Получи первый факт за победу в секторе.";
      return;
    }

    ui.factsList.className = "facts-list";
    collectedFacts.forEach((fact, index) => {
      const item = document.createElement("article");
      item.className = "fact-item";
      const number = document.createElement("span");
      number.textContent = "Факт " + (index + 1);
      const description = document.createElement("p");
      description.textContent = fact.text;
      item.append(number, description);
      ui.factsList.appendChild(item);
    });
  }

  // Блокируем изменение сложности на время активного игрового раунда.
  function setGameActive(isActive) {
    difficultyButtons.forEach((button) => { button.disabled = Boolean(isActive); });
    ui.startGame.disabled = Boolean(isActive);
  }

  window.SpaceNavigator = {
    getCurrentPilot: () => currentPilot,
    getCurrentSector: () => currentSector,
    getCurrentDifficulty: () => currentDifficulty,
    showScreen,
    updateInterface,
    setGameActive,
    renderRating,
    renderFacts
  };

  selectSector(currentSector);
  selectDifficulty(currentDifficulty);
})();
