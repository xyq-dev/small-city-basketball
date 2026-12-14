Component({
  // Static keys are iterable in WXML and in the compatibility renderer.
  data: { lineIndexes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
  properties: { mode: { type: String, value: '' }, rows: { type: Number, value: 3 } },
});
