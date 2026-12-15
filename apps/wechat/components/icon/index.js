const { duotoneIcons, vectorIcons, pngIcons, pngTones } = require('../../utils/icon-registry');

Component({
  properties: {
    name: { type: String, value: 'info' },
    tone: { type: String, value: 'navy' },
    size: { type: Number, value: 18 },
  },
  data: { duotoneIcons, vectorIcons, pngIcons, pngTones },
});
