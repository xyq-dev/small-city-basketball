const {
  duotoneIcons,
  vectorIcons,
  activeVectorIcons,
  pngIcons,
} = require('../../utils/icon-registry');

Component({
  properties: {
    mode: { type: String, value: '' },
    name: { type: String, value: 'home' },
    active: { type: Boolean, value: false },
    size: { type: Number, value: 24 },
  },
  data: { duotoneIcons, vectorIcons, activeVectorIcons, pngIcons },
});
