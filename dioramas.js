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
    id: "paris",
    name: "Paris",
    region: "Île-de-France, France",
    size: "5.1 × 3.0 km",
    url: "dioramas/paris/",
    lat: 48.8625,
    lon: 2.3188,
    summary: "Central Paris and the Seine, from the Eiffel Tower to Notre-Dame. Cruise the river, ride Métro line 6 across Bir-Hakeim, or fly over the zinc rooftops.",
    cover: "images/paris/cover.jpg",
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
      { name: "Eiffel Tower", image: "images/paris/eiffel-tower.jpg" },
      { name: "Notre-Dame", image: "images/paris/notre-dame.jpg" },
      { name: "The Louvre", image: "images/paris/louvre.jpg" },
      { name: "Pont Alexandre III", image: "images/paris/pont-alexandre-iii.jpg" },
    ],
  },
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
