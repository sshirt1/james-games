// 📷 The real plates: pictures from Wikimedia Commons in plates/<name>.jpg (480×240), cut out and made smaller. Only use ones that are public domain,
// CC0, CC BY or CC BY-SA, and always give the maker, the license and the file's name here: the 📷 Who took the plate photos? box shows them.
// Check the number on a plate before using it (one of New Jersey's was rude).
// state: [[our file, Commons file, who made it, license, what it says under it]…], the usual one first. DRAWN: the newest plate has no free photo
// yet, so our drawing (plates.js) shows too, or alone.
const BY = 'CC BY 4.0', SA = 'CC BY-SA 4.0', PD = 'public domain', Z = 'CC0', Q = 'SuperSonic337', K = 'Zcarstvnz';
const OLD = 'The older one, still on the road';
export const PHOTOS = {
  AK: [['AK', 'Alaska 2020 License Plate.jpg', K, SA]], AZ: [['AZ', '2005 Arizona License Plate.png', 'Dax44', BY]], AR: [['AR', 'Arkansas 2011 license plate.jpg', Q, Z]],
  CA: [['CA', 'California 2018 License Plate.jpg', K, SA]], CO: [['CO', 'CO License Plate (2000-2015).jpg', 'AnonymousEditor95', BY]], CT: [['CT', '2015 to Present Connecticut license plate.jpg', 'David Nicholson', SA]],
  DE: [['DE', 'Delaware plate, 2008 series with 2013 sticker.png', 'State of Delaware', PD]], DC: [['DC', 'Washington, D.C. license plate, 2017.png', 'District of Columbia DMV', PD]],
  FL: [['FL', 'Florida License Plate 2026-present.jpg', 'Spixelic', Z]], GA: [['GA', 'Georgia RXK8223.jpg', 'Popcornpal', Z]], HI: [['HI', '1991 Hawaii license plate MNG 728.jpg', 'Tigerdude', PD]],
  ID: [['ID', 'Idaho Sample Plate.jpg', 'Idaho Transportation Department', Z]], IL: [['IL', '2017 Illinois License Plate.png', 'SaltyCruton', Z]], IN: [['IN', 'Indiana license plate.jpg', Q, Z]], IA: [['IA', 'Iowa license plate.jpg', Q, Z]],
  KS: [['KS', 'Kansas 1234ABC.jpg', 'CwenSpace', BY, OLD]], KY: [['KY', 'Kentucky license plate.jpg', Q, Z]], LA: [['LA', 'Louisiana America 250 license plate.jpg', 'SuperSonic338', Z]],
  ME: [['ME', 'Sample license plate of Maine, 2025.png', 'Maine Bureau of Motor Vehicles', PD, 'The plain one']], MD: [['MD', 'Maryland 2016 License Plate.jpg', K, SA]], MA: [['MA', 'Massachusetts 2011 license plate.png', 'Zcarstvnz and Dickelbers', SA]],
  MI: [['MI', '2017 Michigan state license plate, DNJ-0955.jpg', 'Jtplates', PD]], MN: [['MN', 'ABC 123 currently MN plate from my collection.png', 'Drake317', PD]], MS: [['MS', 'Mississippi 2024 license plate.jpg', Q, Z]],
  MO: [['MO', 'Missouri Passenger Car License Plate 2020.png', K, SA]], MT: [['MT', 'Montana 2010-present standard plate (new font).jpg', 'Broz1014', SA]], NV: [['NV', 'NV-plate.jpg', 'JBAkin', BY]],
  NH: [['NH', 'New Hampshire license plate.jpg', Q, Z]], NJ: [['NJ', 'New Jersey sample license plate, 2019.png', 'State of New Jersey', PD]],
  NM: [['NM', '2019 New Mexico License Plate.jpg', 'DodgeCaravan17', SA, 'The turquoise one'], ['NM2', '2025 New Mexico RV License Plate.jpg', 'Walser.FL', Z, 'The yellow one (this is from a camper)']],
  NY: [['NY', 'HUY 2444.jpg', 'Oleg Yunakov', SA, OLD]], NC: [['NC', '2020 North Carolina License Plate.png', 'Jettacar', SA]], ND: [['ND', 'North Dakota license plate.jpg', Q, Z]], OH: [['OH', '2021 Ohio License Plate.png', 'Ohio Bureau of Motor Vehicles', PD]],
  OK: [['OK', 'PND742.png', 'Blue Bird Visions', SA, OLD]], OR: [['OR', '2003 Oregon License Plate.jpg', 'Flxibles', SA]],
  PA: [['PA', 'PA RegistrationPlate New.png', 'Loganberry2024', Z, 'The new one'], ['PA2', '2017 Pennsylvanian license plate.png', 'Dave Frankel', PD, OLD]],
  RI: [['RI', 'License Plate of Rhode Island.png', 'Mikeyspeed7', Z]], SC: [['SC', '2020 South Carolina passenger car rear license plate.png', K, SA, OLD]], SD: [['SD', 'South Dakota license plate.jpg', Q, Z]],
  TN: [['TN', '2022 Tennessee License Plate Base - Standard Automobile.png', 'Mhuy222', SA]], TX: [['TX', 'Texas Passenger Car License Plate 2020.png', K, SA]], UT: [['UT', 'UTnewfont.png', 'JBAkin', SA]],
  VT: [['VT', 'Vermont 2017 License Plate.jpg', K, SA]], VA: [['VA', 'Virginia 2016 License Plate.jpg', 'Virginia DMV', PD]], WA: [['WA', 'CPU4704 Unembossed Washington License Plate.jpg', 'Reagan Dodd', Z]],
  WV: [['WV', 'West Virginian license plate, c. 2021.png', 'Corb Moister', PD, OLD]], WI: [['WI', '2024 Wisconsin Passenger AXS-2802.jpg', 'GDog507', BY]],
};
export const DRAWN = { AL: 'Our drawing', NE: 'Our drawing', WY: 'Our drawing', KS: 'The new one (our drawing)', NY: 'The new one (our drawing)', OK: 'The new one (our drawing)', SC: 'The new one (our drawing)', WV: 'The new one (our drawing)', ME: 'The pine tree one (our drawing)' };
export const twoPics = (s) => (PHOTOS[s.id] || []).length + (DRAWN[s.id] ? 1 : 0) > 1;
// the pictures for a state's card, as HTML; `draw` is plates.js's plate()
export const pics = (s, draw) => {
  const L = (PHOTOS[s.id] || []).map(([f, , , , cap]) => [`<img src="./plates/${f}.jpg" width="480" height="240" alt="A real ${s.name} license plate">`, cap]);
  if (DRAWN[s.id]) L.push([draw(s), DRAWN[s.id]]);
  return `<div class="pics${twoPics(s) ? ' two2' : ''}">${L.map(([h, c]) => `<figure>${h}${c ? `<figcaption>${c}</figcaption>` : ''}</figure>`).join('')}</div>`;
};
const LINK = { [BY]: 'https://creativecommons.org/licenses/by/4.0/', [SA]: 'https://creativecommons.org/licenses/by-sa/4.0/' };
export const credits = (name) => Object.entries(PHOTOS).sort((a, b) => name(a[0]).localeCompare(name(b[0]))).flatMap(([id, l]) => l.map(([, file, by, lic]) => `<li><b>${name(id)}</b>: <a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}" target="_blank" rel="noopener">photo</a> by ${by}, ${LINK[lic] ? `<a href="${LINK[lic]}" target="_blank" rel="noopener">${lic}</a>` : lic}</li>`)).join('');
