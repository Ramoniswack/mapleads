# mapleads

**Business leads from OpenStreetMap.** List every cafe, hotel, dentist or travel agency in a city, with phone numbers, websites, emails, addresses and opening hours, as CSV, JSON or GeoJSON.

It's a free, legal alternative to scraping Google Maps. The data comes from [OpenStreetMap](https://www.openstreetmap.org) through its public APIs, so there's no API key, no headless browser and no ban.

**Use it in your browser: [ramoniswack.github.io/mapleads](https://ramoniswack.github.io/mapleads/)**. Nothing to install, and it works on phones. There's also a command-line tool for scripts.

![The mapleads web app: 240 hotels in Pokhara with a phone number but no website, on a map and in a list; on a phone, 252 trekking agencies in Thamel](docs/web-app.jpg)

## Web app

1. **Search** one of 79 categories in a city, e.g. *Consultancies* in *Kathmandu* or *Bike & scooter rentals* in *Pokhara*. Places are suggested as you type. Or type any word to find places named after it (*Himalayan Java*), or pan the map and tap **Search this area**.
2. **Filter** with one tap: *No website*, *Has phone*, *Has email*, *Any contact*. Each chip shows how many places it leaves. Places with the most contact details come first.
3. **Act on it.** Tap a place to call it, open its website or get directions. **Export** the list as CSV for Excel or Google Sheets, or as GeoJSON for Google My Maps.
4. **Share** the link. It reruns the same search with the same filters, e.g. [hotels in Pokhara with a phone but no website](https://ramoniswack.github.io/mapleads/?q=hotel&in=Pokhara%2C+Nepal&f=noWebsite,hasPhone).

Searches go straight from your browser to the public OpenStreetMap servers. There's no backend and nothing is stored.

## Command line

![mapleads finding 875 hotels in Pokhara and plotting them on a map](docs/demo.jpg)

```console
$ mapleads cafe "Pokhara, Nepal" -no-website -has-phone -o leads.csv
searching cafe in Pokhara, Kaski, Gandaki Province, Nepal
184 places: 40 with phone, 13 with website, 10 with email; 31 match your filters
```

That gives 31 cafes in Pokhara that have a phone number but no website. If you build websites, that's a call list.

## Who it's for

- **Freelancers and agencies:** find shops with no website (`-no-website`) or no online presence at all.
- **Sales and outreach:** get a clean CSV of clinics, gyms or hotels in a territory to bring into a CRM.
- **Researchers and journalists:** count and map services, for example pharmacies within 2 km of a point.
- **Travellers and locals:** export every guest house in Lakeside to GeoJSON and open it in Google My Maps.

## Install

Download a binary from [Releases](https://github.com/Ramoniswack/mapleads/releases) (Windows, macOS, Linux), or use Go:

```sh
go install github.com/Ramoniswack/mapleads@latest
```

## Usage

```sh
mapleads <category> <place> [flags]
```

```sh
mapleads hotel "Pokhara, Nepal" -o hotels.geojson         # all hotels, guest houses, hostels
mapleads travel_agency "Kathmandu, Nepal" -has-email      # trekking agencies with an email
mapleads dentist "Berlin, Germany" -no-website -o ber.csv # dentists without a website
mapleads gym -near 27.7149,85.3123 -radius 1500           # gyms within 1.5 km of Thamel
mapleads -tag shop=bicycle "Lalitpur, Nepal"              # any OSM tag
mapleads -tag "name~momo" "Kathmandu, Nepal"              # places with "momo" in the name
mapleads -list                                            # the 79 built-in categories
```

Flags can go before or after the category and place.

| Flag | Meaning |
| --- | --- |
| `-o file` | Write to a file. The format follows the extension: `.csv`, `.json` or `.geojson`. |
| `-format` | Set the format explicitly: `csv` (default), `json` or `geojson`. |
| `-no-website` / `-has-website` | Places without / with a website. |
| `-has-phone`, `-has-email` | Places with a phone number / an email address. |
| `-has-contact` | Places with a phone, an email or a Facebook/Instagram page. |
| `-near lat,lon` `-radius m` | Search a circle instead of a named place (radius up to 50 km). |
| `-tag key=value` | Search any [OSM tag](https://wiki.openstreetmap.org/wiki/Map_features). `-tag shop=hairdresser\|barber` matches either value, `-tag craft` matches any value. `-tag name~paraglid` matches a pattern, ignoring case. Repeat the flag to combine tags. |
| `-unnamed` | Keep places that have no name (skipped by default). |
| `-no-cache` | Ask the servers again instead of reusing answers from the last 24 hours. |
| `-overpass url` | Use an Overpass mirror, e.g. `https://overpass.kumi.systems/api/interpreter`. |

### Categories

Everyday words map to the tags mappers actually use. For example, `hotel` also finds guest houses, hostels and motels, `salon` finds hairdressers and barbers, and `trekking` finds travel agencies and guides. Run `mapleads -list` to see them all:

```
accountant  bakery  bank  bar  beauty  cafe  car_repair  clinic  clothes  college
coworking  dentist  electronics  fast_food  furniture  gym  hairdresser  hardware
hospital  hotel  jewelry  kindergarten  lawyer  optician  pharmacy  real_estate
restaurant  school  spa  supermarket  travel_agency  vet
```

### Output

Each row has: `name, category, phone, email, website, facebook, instagram, address, city, opening_hours, lat, lon, osm`.

- **Phone and email** merge OSM's different spellings (`phone`, `contact:phone`, `mobile`, …), and lists are joined with `; `.
- **Duplicates are merged.** A shop is often mapped twice in OSM, as a point and as its building. Entries with the same name less than 60 m apart become one row that keeps every contact detail.
- **`osm`** links to the place on openstreetmap.org. If a detail is wrong or missing, you can fix it there for everyone.

## How it works

1. [Nominatim](https://nominatim.org) turns the place name into an OSM area. A town or suburb that is mapped only as a point gets a circle sized to the kind of place (about 7 km for a city, 1.5 km for a suburb).
2. An [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API) query lists every node, way and relation with the category's tags inside that area, with a center point for buildings. Where tagging is patchy, a category also matches names: most paragliding companies in Pokhara are tagged as travel agencies, so *paragliding* looks for "paraglid" in names too and finds 30 instead of 8.
3. mapleads normalises the tags, drops unnamed places, merges duplicates, applies your filters and writes the file.

mapleads stays inside the public servers' usage policies:
- at most one request a second, with an identifying User-Agent
- retries with backoff when Overpass is busy
- answers cached on disk for a day, so running the same search again is instant and costs the servers nothing

## Good to know

- **Coverage depends on local mappers.** Kathmandu, Pokhara and most European cities are well mapped; small towns may be thin. Each run prints how many places have a phone, website and email, so you know what you got.
- **Data licence.** OpenStreetMap data is © OpenStreetMap contributors under the [ODbL](https://www.openstreetmap.org/copyright). You can use it commercially, but credit OpenStreetMap when you publish it.
- **Be a good neighbour.** Don't spam the contacts you find, and follow your local rules on cold outreach.

## Development

```sh
go test ./...   # uses fake servers, no network needed
go run . cafe "Pokhara, Nepal"

cd web
npm install
npm run dev     # http://localhost:3000
npm test
```

The web app (`web/`) is Next.js, TypeScript and Tailwind, with MapLibre and [OpenFreeMap](https://openfreemap.org) tiles. It's exported as a static site to GitHub Pages.

Two shared files keep the CLI and the app in step:
- `internal/lead/presets.json`: the categories, read by both
- `testdata/queries.json`: the Overpass queries both must generate, byte for byte

MIT licensed.
