/* Настройки сложности сектора «Сброс посылки». */
window.DropConfig = {
  easy: { 
    targetSectors: 7, 
    duration: 30, 
    orbitSpeed: 2,
    orbitCount: 2,
    lives: 5,
    points: 50,
    penalty: 100
  },
  normal: { 
    targetSectors: 9, 
    duration: 40, 
    orbitSpeed: 2.5,
    orbitCount: 3,
    lives: 4,
    points: 75,
    penalty: 150
  },
  hard: { 
    targetSectors: 12, 
    duration: 50, 
    orbitSpeed: 3,
    orbitCount: 4,
    lives: 3,
    points: 100,
    penalty: 200
  }
};
