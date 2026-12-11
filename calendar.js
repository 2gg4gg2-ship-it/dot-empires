// Исторический календарь: 360 игровых дней = год, четыре сезона по 90 дней. Без DOM и без импортов.
export const DAYS_PER_YEAR = 360;
export const SEASON_DAYS = 90;
export const SEASONS = ['Весна', 'Лето', 'Осень', 'Зима'];
export const yearOf = day => Math.floor((day - 1) / DAYS_PER_YEAR) + 1;
export const seasonOf = day => Math.floor(((day - 1) % DAYS_PER_YEAR) / SEASON_DAYS);   // 0..3
export const calendarLabel = day => `Год ${yearOf(day)} · ${SEASONS[seasonOf(day)]} (День ${day})`;
