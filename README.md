# Boar Simulator

A 3D browser sandbox game. You are a wild boar who was told to stay in the pen. Headbutt, lick, drive, fly and fall off things on an island with a town, farm, forest, mountain, lake and funfair.

## Play it on your computer

The game has to be opened through a small web server, not by double-clicking `index.html`. With Python installed, open a terminal in this folder and run:

```
python -m http.server 8000
```

Then open http://localhost:8000 in your browser.

## Controls

| Key | On foot | In a vehicle |
|---|---|---|
| WASD | Move | Drive, steer |
| Mouse | Look | Look, steer the plane |
| Space | Jump, again to flip, land on your feet when falling | Hop, or climb in the plane |
| Shift | Sprint | Turbo |
| Click | Headbutt, hold for more | Horn, or drop a melon from the plane |
| E | Tongue, use things, get in | Get out |
| T | | Next radio station |
| M | Map (pauses the game) | Map |
| Q | Next objective | Next objective |
| R | Get unstuck | Flip upright |

It also has touch controls for phones.

## Made with

- [Three.js](https://threejs.org) for the 3D graphics (MIT)
- [Rapier](https://rapier.rs) for the physics (Apache 2.0)
- Blender for the models
- Rammetto One and Barlow Condensed fonts (SIL Open Font License)

The licences for these are in the `licenses` folder. The music and sounds were made for this game.
