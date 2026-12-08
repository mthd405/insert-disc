# INSERT DISC

Sit in a car at night, in the rain. Grab a CD from the armrest, put it in the radio, press play.

**Live:** https://insert-disc.app · by [@s4nt1_405](https://x.com/s4nt1_405) / [mthd_405](https://mthd405.xyz)

Built with React Three Fiber, Three.js and Vite. Deployed on Vercel; album suggestions are stored in Supabase.

## Run it

```bash
npm install
npm run dev        # http://127.0.0.1:5188
```

The functions in `api/` (album search and suggestions) also run in the dev server. Search works out of the box (it asks MusicBrainz). Sending suggestions needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY` in the environment; without them the panel says suggestions are closed.

## Where things are

- `src/scene` — the car, the camera, the rain, the radio and the CDs
- `src/ui` — loading screen, HUD, now playing, the suggest panel
- `src/audio` — rain and music
- `api/` — `buscar` (album search over MusicBrainz + Cover Art Archive) and `sugerir` (save a suggestion)
- `blender/` and `scripts/` — the pipeline that builds the car model, the textures, the album art and the sounds
- `docs/` — design notes and the work log (in Spanish)

Debug flags: `?auto=1` enters without sound, `?prueba=flujo&discos=1` runs the flow test with one disc.

## Contributing

Issues and pull requests are welcome. Keep the desktop look as it is and check that nothing gets slower: the scene has a tight GPU budget.

## License

Code: MIT (see `LICENSE`). Assets keep their own licenses, see `CREDITS.md`. Album artwork and music belong to their owners. Non-commercial fan project.
