// Единый масштаб построек. Прежний масштаб 0.2 (замок 30, здание 17 ед.) увеличен ровно в 3 раза.
// Все дистанции, зависящие от размера замков и зданий, считаются отсюда.
export const BUILDING_SCALE = 1.55;                    // постройки крупнее: применяется в proportions.js (M.FARM и др.)
import { M } from './proportions.js?v=440';
export const CASTLE_W = M.CAPITAL;              // ширина замка, м = px (84)
export const BUILD_W = M.BUILDING;                 // визуальный размер здания на карте (×1.4 к 85; исходно 34)
export const K3 = BUILDING_SCALE / 0.2;         // множитель относительно прежнего масштаба (3)
export const ROAD_W = M.ROAD_MAIN;                // ширина главного тракта, м (12)

// Расстояния, пересчитанные под увеличенные постройки (px = единицы мира)
export const CASTLE_WATER = 215;        // отступ центра замка от рек и берега моря: 115–130
export const BUILD_WATER = 28;          // отступ от воды: ×1.4 к 20
export const BUILD_GAP = 110;            // минимум между зданиями игрока: ×1.4 к 92
export const BOT_GAP = 110;              // то же для ботов: ×1.4 к 92
export const BUILD_RING = [330, 700];    // кольцо спавна вокруг замка: ×1.4 к [182, 392]
