import React from 'react';

export const K_RECENT = 'qazgost_one_recent';
export const readJson = (k, fb) => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? fb; } catch { return fb; } };
export const writeJson = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память телефона заполнена */ } };
export const Icon = ({ src, size = 44 }) => <img src={src} alt="" width={size} height={size} draggable="false" loading="lazy" />;
