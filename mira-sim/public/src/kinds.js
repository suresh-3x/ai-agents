// How each kind of vehicle and person moves, and the paints they come in. Pure data: the game server reads it too.
// How each kind drives: how many roam the streets, their speed range (m/s), size, and how the player's one handles.
export const KINDS = {
  car: { n: 55, v: [8, 13], len: 4.2, rad: 1.25, max: 31, acc: 7.5, turn: 1.9, name: 'car' },
  sedan: { n: 8, v: [9, 14], len: 4.5, rad: 1.3, max: 46, acc: 14, turn: 2, name: 'sports sedan' },
  suv: { n: 40, v: [8, 13], len: 4.3, rad: 1.3, max: 30, acc: 7, turn: 1.8, name: 'SUV' },
  auto: { n: 90, v: [6, 9.5], len: 2.6, rad: 1, max: 17, acc: 5.5, turn: 2.4, name: 'auto-rickshaw' },
  bike: { n: 110, v: [7, 12], len: 1.6, rad: .6, max: 27, acc: 9, turn: 2.6, name: 'scooter' },
  bus: { n: 10, v: [6, 9], len: 10.8, rad: 2.2, max: 19, acc: 3.2, turn: 1.1, name: 'bus' },
  truck: { n: 16, v: [6, 9], len: 7, rad: 1.9, max: 20, acc: 3.5, turn: 1.2, name: 'truck' },
  person: { n: 380, v: [1, 1.6], len: .5, rad: .4 },
};
export const PAINTS = { sedan: ['#b3001b', '#111318', '#f2b705', '#f4f4f2'], suv: ['#f4f4f2', '#2b2d31', '#8d9299', '#5a1f1f', '#d6d0c2'], car: ['#f4f4f2', '#c9ccd1', '#2b2d31', '#8a1f1f', '#274b7a', '#d6d0c2', '#5d6168', '#b5651d'], bike: ['#c62828', '#1f2937', '#1565c0', '#e0e0e0', '#2e7d32'], truck: ['#d8cfc0', '#b9c4cc', '#c9a26a', '#9fb3a3'],
  person: ['#d9534f', '#4a7fb5', '#e8e2d0', '#3d8b5f', '#e0a030', '#7d5ba6', '#f08a9b', '#30343b', '#f2f2f2', '#c2185b'] };
