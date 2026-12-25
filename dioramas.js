// Everything you would normally edit lives here.
// Rename the site by changing `name`. Add a diorama by adding an entry to the
// top of DIORAMAS: the first one becomes the opening picture.

const SITE = {
  name: "Little Blue Atlas",
  intro: "Real cities and landscapes, rebuilt as models you can turn, light and walk through in your browser.",
  sister: { name: "Blueprint Museum", url: "https://blueplanet-ai.github.io/blueprint-museum/" },
};

const DIORAMAS = [
  {
    id: "san-francisco",
    name: "San Francisco",
    region: "California, United States",
    size: "3.6 × 4.2 km",
    url: "dioramas/san-francisco/",
    lat: 37.794,
    lon: -122.407,
    summary: "Downtown and the bay, from City Hall to Pier 39. Ride a cable car, follow the ferry, or take off by jetpack.",
    cover: "images/san-francisco/plate-18.jpg",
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
      { name: "Ferry Building", image: "images/san-francisco/ferry-building.jpg" },
      { name: "Lombard Street", image: "images/san-francisco/lombard-street.jpg" },
      { name: "Coit Tower", image: "images/san-francisco/coit-tower.jpg" },
      { name: "Pier 39", image: "images/san-francisco/pier-39.jpg" },
    ],
  },
];
