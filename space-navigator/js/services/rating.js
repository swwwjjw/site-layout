/* Сервис расчёта и сортировки рейтинга пилотов. */
(function () {
  "use strict";

  // Получаем лучший результат пилота в указанном секторе.
  // Если у старого профиля статистики сектора ещё нет, считаем результат нулевым.
  function getSectorBestScore(profile, sectorName) {
    const sector = profile && profile.sectors && profile.sectors[sectorName];
    return Math.max(0, Number(sector && sector.bestScore) || 0);
  }

  // Общий рейтинг складывается из трёх личных рекордов — по одному на сектор.
  function getRatingScore(profile) {
    return getSectorBestScore(profile, "defense") +
      getSectorBestScore(profile, "pilot") +
      getSectorBestScore(profile, "drop");
  }

  // Сортируем по сумме трёх рекордов. При равенстве сравниваем результаты
  // по секторам по очереди, а затем — имена пилотов по алфавиту.
  function sortProfiles(profiles) {
    return [...profiles].sort((first, second) => {
      const totalDifference = getRatingScore(second) - getRatingScore(first);
      if (totalDifference !== 0) return totalDifference;

      const sectorNames = ["defense", "pilot", "drop"];
      for (const sectorName of sectorNames) {
        const difference = getSectorBestScore(second, sectorName) -
          getSectorBestScore(first, sectorName);
        if (difference !== 0) return difference;
      }

      return String(first.name || "").localeCompare(String(second.name || ""), "ru");
    });
  }

  window.SpaceRating = {
    getSectorBestScore,
    getRatingScore,
    sortProfiles
  };
})();
