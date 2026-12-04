/**
 * Конфигурация игрового сектора «Защита станции».
 *
 * Все балансировочные значения вынесены из основного контроллера в отдельный
 * объект. Это позволяет изменять скорость, частоту появления астероидов,
 * прочность станции и вероятность бонусов без редактирования игрового цикла.
 *
 * Ключи easy, normal и expert используются в окне выбора сложности.
 */
(function (global) {
  "use strict";

  // Создаем общий объект приложения, если ни один предыдущий скрипт его не создал.
  global.SpaceNavigator = global.SpaceNavigator || {};

  /** Параметры трех уровней сложности для первого сектора. */
  global.SpaceNavigator.difficultyConfig = {
    easy: {
      label: "Новичок",
      multiplier: 1,
      duration: 45,
      spawnMs: 1350,
      speed: 0.62,
      stationHp: 5,
      maxAsteroids: 5,
      bonusChance: 0.18,
      bigChance: 0
    },
    normal: {
      label: "Пилот",
      multiplier: 1.5,
      duration: 45,
      spawnMs: 950,
      speed: 0.88,
      stationHp: 4,
      maxAsteroids: 8,
      bonusChance: 0.12,
      bigChance: 0.13
    },
    expert: {
      label: "Эксперт",
      multiplier: 2,
      duration: 45,
      spawnMs: 650,
      speed: 1.18,
      stationHp: 3,
      maxAsteroids: 12,
      bonusChance: 0.07,
      bigChance: 0.22
    }
  };

  /** Человекочитаемые названия уровней для экранов и статистики. */
  global.SpaceNavigator.difficultyNames = {
    easy: "Новичок",
    normal: "Пилот",
    expert: "Эксперт"
  };

  /**
   * Баланс второго сектора «Орбитальный контроль».
   * Время задается на одну остановку, а не на всю серию заданий.
   * Скорость указана в градусах в секунду, ширина цели — в градусах дуги.
   */
  global.SpaceNavigator.orbitConfig = {
    easy: { tasks: 10, taskTime: 35, speed: 58, targetWidth: 50, multiplier: 1 },
    normal: { tasks: 15, taskTime: 25, speed: 82, targetWidth: 35, multiplier: 1.5 },
    expert: { tasks: 20, taskTime: 18, speed: 112, targetWidth: 20, multiplier: 2 }
  };

  /**
   * Параметры третьего сектора «Космическая трасса».
   * Диапазоны маяков и опасных зон задаются парой [минимум, максимум].
   * Скорость корабля измеряется в условных единицах SVG в секунду.
   */
  global.SpaceNavigator.routeConfig = {
    easy:   { tasks: 10, taskTime: 35, beacons: [2, 2], hazards: [1, 1], speed: 205, multiplier: 1, label: "Новичок" },
    normal: { tasks: 15, taskTime: 25, beacons: [3, 4], hazards: [2, 3], speed: 270, multiplier: 1.5, label: "Пилот" },
    expert: { tasks: 20, taskTime: 18, beacons: [4, 6], hazards: [4, 5], speed: 335, multiplier: 2, label: "Эксперт" }
  };

})(window);
