/**
 * Слой локального хранения игровых данных.
 *
 * Все обращения к localStorage централизованы в этом файле. Игровому контроллеру
 * не требуется знать, как именно браузер читает или записывает JSON-данные.
 * Если доступ к localStorage запрещен настройками браузера или ограничениями
 * режима file://, функции перехватывают исключение и возвращают безопасный
 * результат. Игра продолжает работать в памяти текущей вкладки, но прогресс
 * в таком случае не переживет закрытие страницы.
 */
(function (global) {
  "use strict";

  // Используем единое пространство имен всех модулей проекта.
  global.SpaceNavigator = global.SpaceNavigator || {};

  /**
   * Создает минимальную структуру пустого сохранения.
   * Объект pilots хранит профили по нормализованным позывным, factIds —
   * вспомогательный список открытых фактов текущего профиля.
   *
   * @returns {{pilots: Object, factIds: Array<number>}}
   */
  function createEmptyData() {
    return {
      pilots: {},
      factIds: []
    };
  }

  /**
   * Загружает JSON-сохранение из localStorage.
   * При отсутствии записи, поврежденном JSON или недоступности хранилища
   * возвращает новую пустую структуру вместо остановки приложения.
   *
   * @param {string} storageKey — ключ записи localStorage.
   * @returns {Object} Проверенная структура данных игры.
   */
  function loadData(storageKey) {
    try {
      const savedData = global.localStorage.getItem(storageKey);

      if (!savedData) {
        return createEmptyData();
      }

      const parsedData = JSON.parse(savedData);

      if (
        !parsedData ||
        typeof parsedData !== "object" ||
        !parsedData.pilots ||
        typeof parsedData.pilots !== "object"
      ) {
        return createEmptyData();
      }

      // Мягкая миграция: добавляем отсутствующий список фактов для старых записей.
      if (!Array.isArray(parsedData.factIds)) {
        parsedData.factIds = [];
      }

      return parsedData;
    } catch (error) {
      console.warn("Не удалось прочитать сохранение игры:", error);
      return createEmptyData();
    }
  }

  /**
   * Сериализует объект игры и записывает его в localStorage.
   *
   * @param {string} storageKey — ключ записи localStorage.
   * @param {Object} data — профили и прогресс, которые нужно сохранить.
   * @returns {boolean} true при успешной записи, false при ошибке.
   */
  function saveData(storageKey, data) {
    try {
      global.localStorage.setItem(storageKey, JSON.stringify(data));
      return true;
    } catch (error) {
      console.warn("Не удалось сохранить прогресс:", error);
      return false;
    }
  }

  // Публикуем только две необходимые функции, не раскрывая внутренние детали.
  global.SpaceNavigator.storage = {
    loadData,
    saveData
  };
})(window);
