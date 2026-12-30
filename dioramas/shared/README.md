# Shared by every city

- **`sound.js`** makes the sounds of every city. It is one file, not copied, so a better sound reaches all cities at once. Each city's `js/sounds.js` is a short list of what is heard there, where and in which season. The comment at the top of `sound.js` explains the list.
- **`sounds/`** holds the recordings, for what can't be made well in code. They load the first time someone turns sound on, and only those that the city's list uses.

## A new sound
1. See if one in `HUMS` (goes on) or `CALLS` (short) already fits. `reach`, `level` and `every` can be set in the city's list.
2. If not, try to make it from `tone()` and `hiss()`.
3. If that sounds fake, use a CC0 recording: mono, MP3 at 56 to 64 kbit/s, under 100 KB, with a peak below full scale. Add it to the table below, the city's help panel and the root `README.md`. No other licence, because this repository offers the files for download.

## Recordings
All are CC0, cut and levelled for the models.

| File | Source |
| --- | --- |
| `firework-1.mp3` | [Single Firework](https://freesound.org/people/richwise/sounds/455453/) by richwise |
| `firework-2.mp3` to `firework-4.mp3` | [Fire crackers, New Year 2023](https://commons.wikimedia.org/wiki/File:Fire_crackers_-_New_Year_2023_-_2022-12-31T23-53-56.ogg) by Almanta |
| `rocket.mp3` | [Firework Single Rocket #1](https://freesound.org/people/Kinoton/sounds/347163/) by Kinoton |
| `firecrackers.mp3` | [Chinese Firecrackers](https://freesound.org/people/Lenguaverde/sounds/380157/) by Lenguaverde, recorded in Beijing |
| `notre-dame.mp3` | [Largest bell ringing at Notre Dame de Paris Cathedral](https://freesound.org/people/Mxsmanic/sounds/139110/) by Mxsmanic, the bell Emmanuel on Christmas Day 2011 |
| `cafe.mp3` | [paris cafe ambient with bells short](https://freesound.org/people/giant%20steps/sounds/148852/) by giant steps, a café terrace in Paris in 2011. 13 seconds that repeat without a seam |
| `blackbird-1.mp3` to `blackbird-3.mp3` | [Blackbird02](https://freesound.org/people/Kimskell/sounds/628537/) by Kimskell |
