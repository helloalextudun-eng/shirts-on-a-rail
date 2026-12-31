// The shirts that hang on the rail when the page opens, from left to right. Change this list to open with your own.
// A shirt needs a name, a cut ('drop' for drop shoulder, or 'boxy') and a colour. Everything else can be left out:
//   front, back   a picture in the art folder. 'logo.png' is enough. { file: 'logo.png', size: 60, x: 0, y: 10 } also places it.
//                 size: how wide the print is, as a percentage of the shirt's width. x: cm to the right of the middle. y: cm down from the neck.
//   wash          0.1 to 1. How washed the cloth looks.
//   flip          true: this shirt turns round while it rests.
//   seed          0, 1 or 2. Which of three slightly different hangs it gets.
//   sleeves       a picture in the art folder, 1400 x 175 pixels: one half for each sleeve.
export const SHIRTS = [
  { name: 'White', cut: 'drop', col: '#f4f2ed', seed: 0, flip: true },
  { name: 'Black', cut: 'drop', col: '#131313', seed: 1 },
  { name: 'Sand', cut: 'boxy', col: '#c9b594', seed: 0 },
  { name: 'Olive', cut: 'drop', col: '#5c5f3e', seed: 2, wash: 0.6 },
  { name: 'Sky', cut: 'boxy', col: '#93b4d8', seed: 1, flip: true },
  { name: 'Charcoal', cut: 'drop', col: '#3b3b3e', seed: 0 },
];
