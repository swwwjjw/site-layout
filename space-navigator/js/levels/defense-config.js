/* Настройки сложности сектора «Защита станции». */
window.DefenseConfig = {
  easy: {
    asteroidSpeed: 1,
    spawnInterval: 1500,
    duration: 20,
    pointsPerAsteroid: 10,
    maxHits: 5,
    penalty: 20
  },
  normal: {
    asteroidSpeed: 1.25,
    spawnInterval: 1200,
    duration: 30,
    pointsPerAsteroid: 15,
    maxHits: 4,
    penalty: 30
  },
  hard: {
    asteroidSpeed: 1.5,
    spawnInterval: 900,
    duration: 40,
    pointsPerAsteroid: 20,
    maxHits: 3,
    penalty: 40
  }
};
