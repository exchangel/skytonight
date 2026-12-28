# skytonight

![skytonight on a phone](docs/cover.png)

Is tonight a good night for the telescope? skytonight gives the night a score
from 0 to 100 for your place and shows what you can see with your equipment,
when and in which direction.

**Open it:** https://exchangel.github.io/skytonight/

## What it shows

- **Tonight:** the score and the reasons for it, hour by hour
- **Week:** the next seven nights
- **Objects:** about 220 planets, clusters, galaxies, double stars and
  constellations, from easy to hard, with a sky map for each one
- **Events:** eclipses, meteor showers and planets that meet
- Emails on good nights, for events and when the aurora could be visible
- A red mode that keeps your eyes used to the dark
- English, German and Turkish. It opens offline too.

## Run it

You need Node.js 20 or newer.

```sh
npm install
npm test
npm run serve   # http://localhost:8000
```

## Where things are

- `core` the calculations, used by the site and by the emails
- `js` and `css` the site, `css/theme.css` is the look shared with my other
  projects
- `data` the objects and their texts
- `notifier` and `server` the emails, see [docs/setup.md](docs/setup.md)

All texts are in `core/locales` and `data/i18n`. A test checks that no language
misses one.

## Data

Weather: [Open-Meteo](https://open-meteo.com) (CC BY 4.0). Sky:
[Astronomy Engine](https://github.com/cosinekitty/astronomy). Aurora:
[NOAA SWPC](https://www.swpc.noaa.gov). `data/catalog.json` comes from
[OpenNGC](https://github.com/mattiaverga/OpenNGC) (CC BY-SA 4.0).

## License

[MIT](LICENSE) for the code.
