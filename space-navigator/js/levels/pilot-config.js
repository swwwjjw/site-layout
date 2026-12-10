/* Настройки сложности сектора «Ловкий пилот». */
window.PilotConfig = {
  easy: {
    targetChargers: 9,
    duration: 25,
    lives: 4,
    asteroidSpeed: 1,
    spawnInterval: 1500,
    pointsPerCharger: 20,
    pointsPerAsteroid: 5,
    planets: [
      { orbit: 0.19, speed: 0.42, size: 30, className: "planet-yellow" },
      { orbit: 0.31, speed: -0.29, size: 35, className: "planet-orange" },
      { orbit: 0.43, speed: 0.20, size: 40, className: "planet-blue" }
    ],
    penalty: 40
  },
  normal: {
    targetChargers: 12,
    duration: 35,
    lives: 3,
    asteroidSpeed: 1.25,
    spawnInterval: 1150,
    pointsPerCharger: 35,
    pointsPerAsteroid: 7,
    planets: [
      { orbit: 0.17, speed: 0.58, size: 35, className: "planet-yellow" },
      { orbit: 0.27, speed: -0.39, size: 35, className: "planet-orange" },
      { orbit: 0.37, speed: 0.28, size: 40, className: "planet-blue" },
      { orbit: 0.46, speed: -0.19, size: 45, className: "planet-red" }
    ],
    penalty: 70
  },
  hard: {
    targetChargers: 15,
    duration: 40,
    lives: 2,
    asteroidSpeed: 1.5,
    spawnInterval: 850,
    pointsPerCharger: 50,
    pointsPerAsteroid: 10,
    planets: [
      { orbit: 0.15, speed: 0.72, size: 40, className: "planet-yellow" },
      { orbit: 0.24, speed: -0.51, size: 40, className: "planet-orange" },
      { orbit: 0.33, speed: 0.39, size: 45, className: "planet-blue" },
      { orbit: 0.42, speed: -0.28, size: 50, className: "planet-red" },
      { orbit: 0.48, speed: 0.17, size: 50, className: "planet-purple" }
    ],
    penalty: 100
  }
};
