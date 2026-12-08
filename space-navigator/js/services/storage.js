/* Сервис для создания, поиска и сохранения профилей пилотов. */
(function () {
  "use strict";

  const STORAGE_KEY = "spaceNavigatorProfiles";

  // Приводим имя к единому виду для поиска: убираем крайние пробелы и регистр.
  function normalizeName(name) {
    return String(name || "").trim().toLocaleLowerCase("ru");
  }

  // Проверяем, что у профиля есть основные поля, необходимые приложению.
  function isValidProfile(profile) {
    return profile &&
      typeof profile.name === "string" &&
      profile.name.trim() !== "" &&
      typeof profile.totalScore === "number" &&
      typeof profile.bestScore === "number" &&
      typeof profile.gamesPlayed === "number" &&
      typeof profile.gamesWon === "number";
  }

  // Возвращаем список профилей. Если хранилище пустое или данные повреждены,
  // приложение получает пустой список и может продолжить работу.
  function getProfiles() {
    try {
      const savedData = localStorage.getItem(STORAGE_KEY);
      if (!savedData) return [];

      const profiles = JSON.parse(savedData);
      if (!Array.isArray(profiles)) {
        console.warn("Список профилей имеет неверный формат.");
        return [];
      }

      return profiles.filter(isValidProfile).map((profile) => {
        // Дополняем старые профили полями, которые появились в новых версиях игры.
        if (!profile.sectors || typeof profile.sectors !== "object") profile.sectors = {};
        ["defense", "pilot", "drop"].forEach((sector) => {
          if (!profile.sectors[sector]) profile.sectors[sector] = { bestScore: 0, completed: 0 };
          if (typeof profile.sectors[sector].bestScore !== "number") profile.sectors[sector].bestScore = 0;
          if (typeof profile.sectors[sector].completed !== "number") profile.sectors[sector].completed = 0;
        });
        if (!Array.isArray(profile.facts)) profile.facts = [];
        if (!Array.isArray(profile.history)) profile.history = [];
        return profile;
      });
    } catch (error) {
      console.warn("Не удалось загрузить профили:", error);
      return [];
    }
  }

  // Сохраняем весь список профилей одним значением.
  function saveProfiles(profiles) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(profiles));
      return true;
    } catch (error) {
      console.warn("Не удалось сохранить профили:", error);
      return false;
    }
  }

  // Сравниваем имена по одному правилу: без крайних пробелов и без учёта регистра.
  // Эта проверка нужна и при поиске профиля, и при его последующем сохранении.
  function isSamePilotName(firstName, secondName) {
    return normalizeName(firstName) === normalizeName(secondName);
  }

  // Ищем пилота без учёта регистра букв.
  function findProfile(name) {
    if (!normalizeName(name)) return null;

    return getProfiles().find((profile) =>
      isSamePilotName(profile.name, name)
    ) || null;
  }

  // Создаём профиль с начальными значениями статистики.
  function createProfile(name) {
    const cleanName = String(name || "").trim();
    if (!cleanName) return null;

    const profile = {
      name: cleanName,
      createdAt: new Date().toISOString(),
      totalScore: 0,
      bestScore: 0,
      gamesPlayed: 0,
      gamesWon: 0,
      sectors: {
        defense: { bestScore: 0, completed: 0 },
        pilot: { bestScore: 0, completed: 0 },
        drop: { bestScore: 0, completed: 0 }
      },
      facts: [],
      history: []
    };

    const profiles = getProfiles();
    profiles.push(profile);
    saveProfiles(profiles);

    return profile;
  }

  // Добавляем новый профиль или возвращаем уже существующий.
  // Даже если браузер запрещает LocalStorage, профиль доступен до закрытия страницы.
  function login(name) {
    const cleanName = String(name || "").trim();
    if (!cleanName) {
      return { profile: null, isNew: false, saved: false };
    }

    const existingProfile = findProfile(cleanName);
    if (existingProfile) {
      return { profile: existingProfile, isNew: false, saved: true };
    }

    const profile = createProfile(cleanName);
    const savedProfile = findProfile(cleanName);

    return {
      profile,
      isNew: true,
      saved: Boolean(savedProfile)
    };
  }

  // Сохраняем обновлённый профиль, заменяя старую запись с тем же именем.
  function saveProfile(profile) {
    if (!isValidProfile(profile)) return false;

    if (!profile.sectors || typeof profile.sectors !== "object") profile.sectors = {};
    ["defense", "pilot", "drop"].forEach((sector) => {
      if (!profile.sectors[sector]) profile.sectors[sector] = { bestScore: 0, completed: 0 };
    });
    if (!Array.isArray(profile.facts)) profile.facts = [];
    if (!Array.isArray(profile.history)) profile.history = [];

    const profiles = getProfiles();
    const profileIndex = profiles.findIndex((savedProfile) =>
      isSamePilotName(savedProfile.name, profile.name)
    );

    if (profileIndex === -1) {
      profiles.push(profile);
    } else {
      profiles[profileIndex] = profile;
    }

    return saveProfiles(profiles);
  }

  window.SpaceStorage = {
    normalizeName,
    getProfiles,
    findProfile,
    createProfile,
    login,
    saveProfile
  };
})();
