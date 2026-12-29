const fs = require('fs');

// Screens are PNG: sharp text, and small. One full of photos would be several MB, so that goes as a JPEG in which nobody sees a difference.
const BIG = 1.5e6;
const encode = (image) => { const png = image.toPNG(); return png.length > BIG ? image.toJPEG(92) : png; };
const kind = (data) => (data[0] === 0xff ? 'jpeg' : 'png');
const read = (file) => { const data = fs.readFileSync(file); return { mime: `image/${kind(data)}`, data: data.toString('base64') }; };
const url = (file) => { const { mime, data } = read(file); return `data:${mime};base64,${data}`; };

module.exports = { BIG, encode, kind, read, url };
