import test from 'node:test';
import assert from 'node:assert/strict';
import {
  cleanGeocodeAddress,
  coordsMovedBeyondThreshold,
  estimateEtaMinutes,
  formatAccuracy,
  formatCoords,
  getLocationErrorMessage,
  haversineDistanceKm,
  isActiveTrackingStatus,
  resolveDirectoryCoords,
  sanitizeGeoPoint,
} from './liveLocation.ts';

test('haversineDistanceKm computes accurate distance between known points', () => {
  const dist = haversineDistanceKm(
    { lat: 17.4504, lng: 78.3808 }, // Hitech City
    { lat: 17.4198, lng: 78.3425 } // Gachibowli
  );
  assert.ok(dist > 4.5 && dist < 6.0, `Expected ~5.3 km, got ${dist}`);
  assert.equal(haversineDistanceKm({ lat: 17.4, lng: 78.4 }, { lat: 17.4, lng: 78.4 }), 0);
});

test('estimateEtaMinutes reflects distance and traffic level', () => {
  assert.equal(estimateEtaMinutes(0.02, 'heavy'), 0);
  const light = estimateEtaMinutes(10, 'light');
  const heavy = estimateEtaMinutes(10, 'heavy');
  assert.ok(heavy > light, `Expected heavy (${heavy}) > light (${light})`);
});

test('sanitizeGeoPoint validates bounds and rejects invalid values', () => {
  assert.equal(sanitizeGeoPoint(null), null);
  assert.equal(sanitizeGeoPoint({ lat: 95, lng: 78 }), null);
  assert.equal(sanitizeGeoPoint({ lat: 17, lng: 190 }), null);
  assert.equal(sanitizeGeoPoint({ lat: 'bad', lng: 78 }), null);
  const valid = sanitizeGeoPoint({ lat: 17.45041234, lng: 78.38081234, accuracy: 12.46, heading: 90, speed: 5.5 });
  assert.ok(valid);
  assert.equal(valid.lat, 17.450412);
  assert.equal(valid.lng, 78.380812);
  assert.equal(valid.accuracy, 12.5);
  assert.equal(valid.heading, 90);
  assert.equal(valid.speed, 5.5);
});

test('isActiveTrackingStatus allows live tracking only during active rides', () => {
  assert.equal(isActiveTrackingStatus('ACCEPTED'), true);
  assert.equal(isActiveTrackingStatus('CAPTAIN_ARRIVING'), true);
  assert.equal(isActiveTrackingStatus('ARRIVED'), true);
  assert.equal(isActiveTrackingStatus('IN_PROGRESS'), true);
  assert.equal(isActiveTrackingStatus('COMPLETED'), false);
  assert.equal(isActiveTrackingStatus('CANCELLED'), false);
  assert.equal(isActiveTrackingStatus('EXPIRED'), false);
});

test('formatting helpers and error messages are clear', () => {
  assert.equal(formatCoords(17.4504, 78.3808), '17.45040, 78.38080');
  assert.match(formatAccuracy(6), /High/);
  assert.match(formatAccuracy(28), /Good/);
  assert.match(formatAccuracy(120), /Low/);
  assert.match(getLocationErrorMessage(1), /permission denied/i);
  assert.match(
    getLocationErrorMessage(1, 'Geolocation has been disabled in this document by permissions policy.'),
    /new browser tab/i
  );
  assert.match(getLocationErrorMessage(1, 'Only secure origins are allowed'), /HTTPS/i);
  assert.match(getLocationErrorMessage(3), /timed out/i);
  assert.ok(resolveDirectoryCoords('Hitech City Cyber Towers'));
  assert.equal(resolveDirectoryCoords('Unknown Custom Landmark 999'), undefined);
});

test('cleanGeocodeAddress strips Plus Codes and trailing country suffix', () => {
  assert.equal(
    cleanGeocodeAddress('C9XR+C8M, Madhapur, Hyderabad, Telangana 500081, India'),
    'Madhapur, Hyderabad, Telangana 500081'
  );
  assert.equal(
    cleanGeocodeAddress('Jubilee Hills Road No 36, Hyderabad, India'),
    'Jubilee Hills Road No 36, Hyderabad'
  );
  assert.equal(cleanGeocodeAddress('  Gachibowli  '), 'Gachibowli');
});

test('coordsMovedBeyondThreshold ignores jitter below threshold and detects real moves', () => {
  assert.equal(coordsMovedBeyondThreshold(null, { lat: 17.45, lng: 78.38 }), true);
  assert.equal(coordsMovedBeyondThreshold({ lat: 17.45, lng: 78.38 }, { lat: 17.45, lng: 78.38 }), false);
  // ~1.1m shift in latitude — well below 10m threshold
  assert.equal(
    coordsMovedBeyondThreshold({ lat: 17.45, lng: 78.38 }, { lat: 17.45001, lng: 78.38 }, 10),
    false
  );
  // ~111m shift in latitude — clearly above 10m threshold
  assert.equal(
    coordsMovedBeyondThreshold({ lat: 17.45, lng: 78.38 }, { lat: 17.451, lng: 78.38 }, 10),
    true
  );
});

