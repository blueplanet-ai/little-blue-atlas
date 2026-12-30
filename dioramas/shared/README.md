# Shared by every city

- **`sound.js`** makes the sounds of every city. It is one file, not copied, so a better sound reaches all cities at once. Each city's `js/sounds.js` is a short list of what is heard there, where and in which season. The comment at the top of `sound.js` explains the list.
- **`sounds/`** holds the recordings, for what can't be made well in code. They load the first time someone turns sound on, and only those that the city's list uses.

## A new sound
1. See if one in `HUMS` (goes on) or `CALLS` (short) already fits. `reach`, `level` and `every` can be set in the city's list.
2. If not, try to make it from `tone()` and `hiss()`.
3. If that sounds fake, use a CC0 recording: mono, MP3 at 56 to 64 kbit/s, under 100 KB (the fireworks show is the exception, at 250 KB), with a peak below full scale. Add it to the table below, the city's help panel and the root `README.md`. No other licence, because this repository offers the files for download.

## Recordings
All are CC0, cut and levelled for the models.

| File | Source |
| --- | --- |
| `fireworks.mp3` | [Albi Fireworks 700m away](https://freesound.org/people/Sadiquecat/sounds/884370/) by Sadiquecat, a show in Albi, France, in December 2026. 36 seconds, from 8:10, that repeat without a seam |
| `lion-dance.mp3` | [Lion Dance Drum Rythm - Chinese New Year 2026](https://freesound.org/people/ivolipa/sounds/846021/) by ivolipa, recorded in Hong Kong in February 2026. 8 seconds, from 3:57 |
| `firecrackers.mp3` | [Chinese Firecrackers](https://freesound.org/people/Lenguaverde/sounds/380157/) by Lenguaverde, recorded in Beijing |
| `notre-dame.mp3` | [Largest bell ringing at Notre Dame de Paris Cathedral](https://freesound.org/people/Mxsmanic/sounds/139110/) by Mxsmanic, the bell Emmanuel on Christmas Day 2011 |
| `cafe.mp3` | [paris cafe ambient with bells short](https://freesound.org/people/giant%20steps/sounds/148852/) by giant steps, a café terrace in Paris in 2011. 13 seconds that repeat without a seam |
| `blackbird-1.mp3` to `blackbird-3.mp3` | [Blackbird02](https://freesound.org/people/Kimskell/sounds/628537/) by Kimskell |
