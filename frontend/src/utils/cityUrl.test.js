import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveCityName,
  getCitySlug,
  parseCityFromSearch,
  parseCityFromLocation,
  stripCityPrefix,
  withCityUrl,
} from './cityUrl.js';

test('resolveCityName maps Latin slugs, aliases, and Cyrillic names', () => {
  assert.equal(resolveCityName('Karaganda'), 'Караганда');
  assert.equal(resolveCityName('karaganda/'), 'Караганда');
  assert.equal(resolveCityName('Qaraganda'), 'Караганда');
  assert.equal(resolveCityName('Astana'), 'Астана');
  assert.equal(resolveCityName('Nur-Sultan'), 'Астана');
  assert.equal(resolveCityName('Караганда'), 'Караганда');
  assert.equal(resolveCityName('Ust-Kamenogorsk'), 'Усть-Каменогорск');
  assert.equal(resolveCityName('unknown-city'), null);
});

test('parseCityFromSearch extracts city ID from /?Karaganda/ and combined params', () => {
  assert.equal(parseCityFromSearch('?Karaganda/'), 'Караганда');
  assert.equal(parseCityFromSearch('?Karaganda'), 'Караганда');
  assert.equal(parseCityFromSearch('?city=Karaganda'), 'Караганда');
  assert.equal(parseCityFromSearch('?Karaganda/&tab=cart'), 'Караганда');
  assert.equal(parseCityFromSearch('?tab=cart&Karaganda/'), 'Караганда');
  assert.equal(parseCityFromSearch('?product=42&q=cement'), null);
});

test('parseCityFromLocation handles query city ID and path city segment fallback', () => {
  assert.equal(parseCityFromLocation({ pathname: '/', search: '?Karaganda/' }), 'Караганда');
  assert.equal(parseCityFromLocation({ pathname: '/materials', search: '?Almaty/' }), 'Алматы');
  assert.equal(parseCityFromLocation({ pathname: '/Karaganda/materials', search: '' }), 'Караганда');
  assert.equal(parseCityFromLocation({ pathname: '/materials', search: '' }), null);
});

test('stripCityPrefix leaves normal routes intact and strips leading city segment', () => {
  assert.equal(stripCityPrefix('/'), '/');
  assert.equal(stripCityPrefix('/materials'), '/materials');
  assert.equal(stripCityPrefix('/Karaganda'), '/');
  assert.equal(stripCityPrefix('/Karaganda/materials'), '/materials');
});

test('withCityUrl formats standalone and multi-param URLs with trailing slash city ID', () => {
  assert.equal(withCityUrl('/', 'Караганда'), '/?Karaganda/');
  assert.equal(withCityUrl('/materials', 'Караганда'), '/materials?Karaganda/');
  assert.equal(withCityUrl('/materials?tab=cart', 'Караганда'), '/materials?Karaganda/&tab=cart');
  assert.equal(withCityUrl('/materials?Astana/&product=7&q=бетон', 'Караганда'), '/materials?Karaganda/&product=7&q=бетон');
  assert.equal(withCityUrl('/Karaganda/equipment?city=Astana#top', 'Алматы'), '/equipment?Almaty/#top');
  assert.equal(getCitySlug('Актобе'), 'Aktobe');
});
