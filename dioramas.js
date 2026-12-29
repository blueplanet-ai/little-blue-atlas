// Everything you would normally edit lives here.
// Rename the site by changing `name`. Add a diorama by adding an entry to the
// top of DIORAMAS: the first one becomes the opening picture. Add its link to
// #entries in index.html too, for search engines and readers without JavaScript.

const SITE = {
  name: "Little Blue Atlas",
  // Follows the name in the browser tab and in bookmarks. Keep <title> in index.html the same.
  tagline: "Interactive 3D models of cities",
  intro: "Real cities and landscapes, rebuilt as models you can turn, light and walk through in your browser.",
};

//
// Cutouts are 1616 x 804 WebP, all taken the same way so every slab sits level above the globe:
// - A long lens from far away: about 2.4 x the slab's diagonal, 26.8 degrees above the horizon,
//   aimed at the slab's centre. The normal opening camera is too close and makes a slab look tilted.
// - Turned so the slab's left and right corners are at the same height. Paris (5.1 x 3.0 km) is seen
//   from 31 degrees west of south; a square slab from close to its corner.
// - Scaled so the slab spans x = 4 to 1609, with its lowest corner at y = 798.
const DIORAMAS = [
  {
    id: "sydney",
    name: "Sydney",
    region: "New South Wales, Australia",
    size: "3.1 × 3.4 km",
    url: "dioramas/sydney/",
    lat: -33.8593,
    lon: 151.2125,
    summary: "Sydney Harbour from the Opera House and Harbour Bridge to Circular Quay and Fort Denison. Ride a harbour ferry, cross the bridge by train, or fly between the towers.",
    cover: "images/sydney/cover.webp",
    // The slab at each hour, on a transparent background. Keep the four labels:
    // the sky and globe colours in globe.js are matched to them.
    startHour: "1 pm",
    hours: [
      { label: "8 am", cutout: "images/sydney/cutout-8.webp", sky: "light" },
      { label: "1 pm", cutout: "images/sydney/cutout-13.webp", sky: "light" },
      { label: "6 pm", cutout: "images/sydney/cutout-18.webp", sky: "light" },
      { label: "8 pm", cutout: "images/sydney/cutout-20.webp", sky: "dark" },
    ],
    alt: "Model of Sydney Harbour on a golden sandstone slab, with the Opera House near the front, the Harbour Bridge to its right, and the city towers rising behind",
    details: [
      { name: "Opera House", image: "images/sydney/opera-house.webp" },
      { name: "Harbour Bridge", image: "images/sydney/harbour-bridge.webp" },
      { name: "Circular Quay", image: "images/sydney/circular-quay.webp" },
      { name: "Luna Park", image: "images/sydney/luna-park.webp" },
    ],
  },
  {
    id: "paris",
    name: "Paris",
    region: "Île-de-France, France",
    size: "5.1 × 3.0 km",
    url: "dioramas/paris/",
    lat: 48.8625,
    lon: 2.3188,
    summary: "Central Paris and the Seine, from the Eiffel Tower to Notre-Dame. Cruise the river, ride Métro line 6 across Bir-Hakeim, or fly over the zinc rooftops.",
    cover: "images/paris/cover.webp",
    // The slab at each hour, on a transparent background. Keep the four labels:
    // the sky and globe colours in globe.js are matched to them.
    startHour: "1 pm",
    hours: [
      { label: "8 am", cutout: "images/paris/cutout-8.webp", sky: "light" },
      { label: "1 pm", cutout: "images/paris/cutout-13.webp", sky: "light" },
      { label: "6 pm", cutout: "images/paris/cutout-18.webp", sky: "light" },
      { label: "8 pm", cutout: "images/paris/cutout-20.webp", sky: "dark" },
    ],
    alt: "Model of central Paris on a rectangular slab, with the Eiffel Tower near the front and the Seine winding back towards Notre-Dame",
    details: [
      { name: "Eiffel Tower", image: "images/paris/eiffel-tower.webp" },
      { name: "Notre-Dame", image: "images/paris/notre-dame.webp" },
      { name: "The Louvre", image: "images/paris/louvre.webp" },
      { name: "Pont Alexandre III", image: "images/paris/pont-alexandre-iii.webp" },
    ],
  },
  {
    id: "san-francisco",
    name: "San Francisco",
    region: "California, United States",
    size: "4.5 × 5.1 km",
    url: "dioramas/san-francisco/",
    lat: 37.794,
    lon: -122.407,
    summary: "Downtown and the bay, from City Hall to Pier 39. Ride a cable car, follow the ferry, or take off by jetpack.",
    cover: "images/san-francisco/plate-18.webp",
    // The slab at each hour, on a transparent background. Keep the four labels:
    // the sky and globe colours in globe.js are matched to them.
    startHour: "1 pm",
    hours: [
      { label: "8 am", cutout: "images/san-francisco/cutout-8.webp", sky: "light" },
      { label: "1 pm", cutout: "images/san-francisco/cutout-13.webp", sky: "light" },
      { label: "6 pm", cutout: "images/san-francisco/cutout-18.webp", sky: "light" },
      { label: "8 pm", cutout: "images/san-francisco/cutout-20.webp", sky: "dark" },
    ],
    alt: "Model of downtown San Francisco on a square slab, with the bay in front and the city rising behind it",
    details: [
      { name: "Ferry Building", image: "images/san-francisco/ferry-building.webp" },
      { name: "Lombard Street", image: "images/san-francisco/lombard-street.webp" },
      { name: "Coit Tower", image: "images/san-francisco/coit-tower.webp" },
      { name: "Pier 39", image: "images/san-francisco/pier-39.webp" },
    ],
  },
];
