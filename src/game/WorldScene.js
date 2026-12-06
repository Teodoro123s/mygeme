import Phaser from "phaser";
import { connections, locations, residents } from "../database/worldData.js";
import {
  getResidentWorldStatus,
  hasResidentRoute,
} from "../database/npcScheduleData.js";
import { getWorldPeriod, getWorldPeriodLabel } from "../database/worldTime.js";
import { getWeatherAt, getWeatherById } from "../database/weatherSystem.js";
import { getLocationSafety, NIGHT_ENCOUNTERS } from "../database/dangerSystem.js";
import { getActiveCommunityEvents } from "../database/communityEventSystem.js";

const WEATHER_PARTICLE_TEXTURE = "barangay-rain-drop";

const RESIDENT_COLORS = [
  0x6a8c6b, 0xc67c55, 0x6b7895, 0xa8865d, 0x8a6b93, 0x5e9489,
  0xb27b58, 0x7d8c57, 0x9a6c58, 0x637f91, 0x567b68, 0x9b825d,
  0x7b688e, 0x4f8190, 0xa16c5b, 0x688477, 0x9c7658, 0x65749b,
];

function locationPosition(locationId) {
  const location = locations.find((entry) => entry.id === locationId);
  return location ? { x: location.x * 800, y: location.y * 550 } : null;
}

function residentOffset(index, residentCount) {
  const columns = Math.min(6, residentCount);
  const rows = Math.ceil(residentCount / columns);
  const column = index % columns;
  const row = Math.floor(index / columns);
  return [
    (column - (columns - 1) / 2) * 22,
    (row - (rows - 1) / 2) * 18 - 18,
  ];
}

function diamond(graphics, x, y, width, height, color, alpha = 1) {
  graphics.fillStyle(color, alpha);
  graphics.fillPoints([
    new Phaser.Math.Vector2(x, y - height / 2),
    new Phaser.Math.Vector2(x + width / 2, y),
    new Phaser.Math.Vector2(x, y + height / 2),
    new Phaser.Math.Vector2(x - width / 2, y),
  ], true);
}

export class WorldScene extends Phaser.Scene {
  constructor() {
    super("Barangay");
  }

  create() {
    this.cameras.main.setBackgroundColor("#9eb889");
    const ground = this.add.graphics();
    for (let row = 0; row < 11; row += 1) {
      for (let column = 0; column < 10; column += 1) {
        const x = 28 + column * 82 + (row % 2) * 41;
        const y = 31 + row * 49;
        const color = (row + column) % 4 === 0 ? 0x9ab886 : 0xa8c494;
        diamond(ground, x, y, 84, 51, color);
        ground.lineStyle(1, 0x78966d, 0.26);
        ground.strokePoints([
          new Phaser.Math.Vector2(x, y - 25),
          new Phaser.Math.Vector2(x + 42, y),
          new Phaser.Math.Vector2(x, y + 25),
          new Phaser.Math.Vector2(x - 42, y),
        ], true);
      }
    }

    connections.forEach(([from, to]) => {
      const start = locationPosition(from);
      const end = locationPosition(to);
      this.drawRoad(ground, [[start.x, start.y], [end.x, end.y]]);
    });
    this.drawDecorations();
    locations.forEach((location) => this.drawPlace(location));
    this.residentTooltips = [];
    this.residentSprites = [];
    this.eventMarkers = new Map();
    residents.forEach((resident) => this.drawResident(resident));
    this.input.on("pointermove", (pointer) => this.updateResidentHover(pointer));
    this.input.on("pointerout", () => this.hideResidentTooltips());
    this.player = this.add.container(0, 0).setDepth(20);
    this.player.add([
      this.add.ellipse(0, 13, 30, 12, 0x3c563e, 0.3),
      this.add.rectangle(0, 0, 16, 20, 0x446f83).setStrokeStyle(2, 0x253e4a),
      this.add.rectangle(0, -13, 14, 14, 0xe9bd8f).setStrokeStyle(2, 0x66503a),
      this.add.rectangle(0, -22, 16, 5, 0x4b4032),
    ]);
    this.movePlayer(1, false);

    this.worldLabel = this.add.text(18, 18, "PUROK SAN ISIDRO", {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#f4f0dd",
      backgroundColor: "#3d6046",
      padding: { x: 9, y: 6 },
    }).setDepth(30);
    this.ambientOverlay = this.add.rectangle(0, 0, 800, 550, 0xf2e5ad, 0)
      .setOrigin(0)
      .setDepth(1000);
    this.nightLightOverlay = this.add.graphics().setDepth(1001);
    this.drawNightLights();
    this.cloudCover = this.add.graphics().setDepth(900);
    this.drawCloudCover();
    this.wetGroundOverlay = this.add.rectangle(0, 0, 800, 550, 0x7897ad, 0)
      .setOrigin(0)
      .setDepth(950);
    this.lightningFlash = this.add.rectangle(0, 0, 800, 550, 0xe7efff, 0)
      .setOrigin(0)
      .setDepth(1200);
    this.safetyIndicatorText = this.add.text(0, 0, "", {
      fontFamily: "monospace",
      fontSize: "8px",
      color: "#f7e9c2",
      backgroundColor: "#4b4134",
      padding: { x: 5, y: 3 },
    }).setOrigin(0.5).setDepth(1250).setVisible(false);
    this.rainEmitter = null;
    this.lightningTimer = null;
    this.currentWeather = null;
    this.createWeatherParticleTexture();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.clearWeatherEffects();
      if (this.textures.exists(WEATHER_PARTICLE_TEXTURE)) {
        this.textures.remove(WEATHER_PARTICLE_TEXTURE);
      }
    });
    this.game.events.emit("barangay-ready", this);
  }

  drawCloudCover() {
    this.cloudCover.fillStyle(0xd7d5c1, 0.2);
    [[90, 75], [285, 105], [515, 70], [710, 115]].forEach(([x, y]) => {
      this.cloudCover.fillEllipse(x, y, 132, 28);
      this.cloudCover.fillEllipse(x - 24, y - 10, 52, 23);
      this.cloudCover.fillEllipse(x + 19, y - 13, 61, 29);
    });
    this.cloudCover.setVisible(false);
  }

  drawNightLights() {
    this.nightLightOverlay.clear();
    locations.filter((location) => getLocationSafety(location.id)?.illuminated)
      .forEach((location) => {
        const { x, y } = locationPosition(location.id);
        this.nightLightOverlay.fillStyle(0xf2d28b, 0.035);
        this.nightLightOverlay.fillCircle(x, y + 15, 44);
        this.nightLightOverlay.fillStyle(0xf2d28b, 0.055);
        this.nightLightOverlay.fillCircle(x, y + 15, 25);
        this.nightLightOverlay.fillStyle(0xf2d28b, 0.075);
        this.nightLightOverlay.fillCircle(x, y + 15, 12);
      });
    this.nightLightOverlay.setVisible(false);
  }

  createWeatherParticleTexture() {
    if (this.textures.exists(WEATHER_PARTICLE_TEXTURE)) return;
    const graphics = this.make.graphics({ x: 0, y: 0, add: false });
    graphics.fillStyle(0xc8dbe2, 1);
    graphics.fillRect(0, 0, 2, 9);
    graphics.generateTexture(WEATHER_PARTICLE_TEXTURE, 2, 9);
    graphics.destroy();
  }

  clearWeatherEffects() {
    if (this.rainEmitter) {
      this.rainEmitter.stop();
      this.rainEmitter.destroy();
      this.rainEmitter = null;
    }
    if (this.lightningTimer) {
      this.lightningTimer.remove(false);
      this.lightningTimer = null;
    }
    if (this.lightningFlash) {
      this.tweens.killTweensOf(this.lightningFlash);
      this.lightningFlash.setAlpha(0);
    }
  }

  updateWeatherVisuals(weatherId) {
    if (weatherId === this.currentWeather) return;
    this.clearWeatherEffects();
    this.currentWeather = weatherId;
    const isRainy = weatherId === "RAINY";
    const isStormy = weatherId === "STORMY";
    this.cloudCover.setVisible(weatherId !== "SUNNY");
    this.wetGroundOverlay.setAlpha(isStormy ? 0.1 : isRainy ? 0.055 : 0);

    if (isRainy || isStormy) {
      this.rainEmitter = this.add.particles(0, 0, WEATHER_PARTICLE_TEXTURE, {
        x: { min: 0, max: 800 },
        y: 0,
        lifespan: { min: 450, max: 750 },
        speedX: { min: -35, max: -15 },
        speedY: { min: 360, max: isStormy ? 520 : 430 },
        quantity: isStormy ? 3 : 2,
        frequency: isStormy ? 45 : 70,
        maxAliveParticles: isStormy ? 180 : 120,
        alpha: { start: 0.6, end: 0.08 },
        scale: { start: 0.9, end: 0.55 },
      }).setDepth(1100);
    }

    if (isStormy) {
      this.lightningTimer = this.time.addEvent({
        delay: 9000,
        loop: true,
        callback: () => {
          this.lightningFlash.setAlpha(0.28);
          this.tweens.add({
            targets: this.lightningFlash,
            alpha: 0,
            duration: 260,
            ease: "Cubic.Out",
          });
        },
      });
    }
  }

  drawRoad(graphics, points) {
    graphics.lineStyle(17, 0xb8a982, 0.95);
    graphics.beginPath();
    graphics.moveTo(points[0][0], points[0][1] + 30);
    points.slice(1).forEach(([x, y]) => graphics.lineTo(x, y + 30));
    graphics.strokePath();
    graphics.lineStyle(2, 0xd4c59f, 0.7);
    graphics.beginPath();
    graphics.moveTo(points[0][0], points[0][1] + 30);
    points.slice(1).forEach(([x, y]) => graphics.lineTo(x, y + 30));
    graphics.strokePath();
  }

  drawDecorations() {
    const decor = this.add.graphics();
    [[190, 150], [400, 150], [610, 150], [190, 285], [400, 285], [610, 285], [400, 405]].forEach(([x, y], index) => {
      decor.fillStyle(0x705238, 1);
      decor.fillRect(x - 4, y, 8, 24);
      decor.fillStyle(index % 2 ? 0x587e54 : 0x4f7650, 1);
      decor.fillCircle(x, y - 6, 18);
      decor.fillCircle(x - 12, y + 1, 11);
      decor.fillCircle(x + 12, y + 1, 11);
      decor.fillStyle(0x9bbd78, 0.7);
      decor.fillCircle(x - 5, y - 13, 5);
    });
    [[190, 420], [610, 420], [400, 215]].forEach(([x, y]) => {
      decor.fillStyle(0x6d7557, 1);
      decor.fillEllipse(x, y, 30, 11);
      decor.fillStyle(0xe4d8b8, 1);
      decor.fillEllipse(x, y - 7, 28, 10);
    });
  }

  drawPlace(location) {
    const { x, y } = locationPosition(location.id);
    const g = this.add.graphics().setDepth(y - 10);
    if (location.type === "riverside") {
      this.drawRiverside(g, location, x, y);
      return;
    }
    if (location.type === "church") {
      this.drawChurch(g, location, x, y);
      return;
    }
    if (location.type === "residential") {
      this.drawResidentialArea(g, location, x, y);
      return;
    }
    if (location.type === "internet-cafe") {
      this.drawInternetCafe(g, location, x, y);
      return;
    }
    if (location.type === "boarding-house") {
      this.drawBoardingHouse(g, location, x, y);
      return;
    }
    if (location.type === "plaza") {
      diamond(g, x, y + 18, 148, 78, 0xcdbb8b);
      g.lineStyle(2, 0xefe2bd, 0.8);
      g.strokePoints([
        new Phaser.Math.Vector2(x, y - 20),
        new Phaser.Math.Vector2(x + 74, y + 18),
        new Phaser.Math.Vector2(x, y + 56),
        new Phaser.Math.Vector2(x - 74, y + 18),
      ], true);
      g.fillStyle(0x8caa78, 1);
      g.fillCircle(x, y + 18, 21);
      g.fillStyle(0x587b52, 1);
      g.fillCircle(x, y + 8, 15);
      g.fillStyle(0xe1c572, 1);
      g.fillCircle(x, y + 19, 5);
      this.add.text(x, y + 66, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
      return;
    }

    const width = location.type === "school" ? 112 : 92;
    const height = location.type === "hall" ? 67 : 58;
    const front = location.color;
    diamond(g, x, y + 22, width + 34, 39, 0x718365, 0.5);
    g.fillStyle(Phaser.Display.Color.IntegerToColor(front).darken(18).color, 1);
    g.fillPoints([
      new Phaser.Math.Vector2(x - width / 2, y - height / 2),
      new Phaser.Math.Vector2(x, y - height / 2 + 20),
      new Phaser.Math.Vector2(x, y + height / 2 + 20),
      new Phaser.Math.Vector2(x - width / 2, y + height / 2),
    ], true);
    g.fillStyle(front, 1);
    g.fillRect(x, y - height / 2 + 20, width / 2, height);
    g.fillStyle(0x8d5544, 1);
    g.fillPoints([
      new Phaser.Math.Vector2(x - width / 2 - 7, y - height / 2),
      new Phaser.Math.Vector2(x, y - height / 2 - 25),
      new Phaser.Math.Vector2(x + width / 2 + 7, y - height / 2),
      new Phaser.Math.Vector2(x, y - height / 2 + 23),
    ], true);
    g.fillStyle(0x544538, 1);
    g.fillRect(x - 5, y + height / 2 - 22, 11, 24);
    g.fillStyle(0xdce9d3, 1);
    g.fillRect(x + 18, y - 5, 15, 13);
    g.fillStyle(0x6f4939, 1);
    g.fillRect(x + 24, y - 5, 2, 13);
    g.fillRect(x + 18, y, 15, 2);
    if (location.type === "store") {
      g.fillStyle(0x4e7586, 1);
      g.fillRect(x - width / 2 + 5, y + 3, 15, 16);
      g.fillStyle(0xf3db87, 1);
      g.fillRect(x - width / 2 - 3, y - 19, width + 6, 10);
      g.lineStyle(1, 0x5b4836, 1);
      g.strokeRect(x - width / 2 - 3, y - 19, width + 6, 10);
      this.add.text(x, y - 12, "SARI-SARI", {
        fontFamily: "monospace", fontSize: "7px", color: "#4e4934",
      }).setOrigin(0.5).setDepth(y + 1);
    } else if (location.type === "hall") {
      g.fillStyle(0xe8d8a6, 1);
      g.fillRect(x - 29, y - 18, 58, 4);
      g.fillStyle(0xe9c87a, 1);
      g.fillRect(x - 2, y - height / 2 - 8, 4, 10);
    } else if (location.type === "school") {
      g.fillStyle(0xd8e8d1, 1);
      g.fillRect(x - 5, y - height / 2 + 12, 4, 11);
    } else if (location.type === "health-center") {
      g.fillStyle(0xf4eee1, 1);
      g.fillRect(x - 29, y - 18, 19, 17);
      g.fillStyle(0x9a574a, 1);
      g.fillRect(x - 22, y - 13, 5, 15);
      g.fillRect(x - 27, y - 8, 15, 5);
    } else {
      g.fillStyle(0x6e5136, 1);
      g.fillRect(x - 15, y + 2, 30, 4);
    }

    this.add.text(x, y + height / 2 + 24, location.name, this.labelStyle())
      .setOrigin(0.5).setDepth(50);
  }

  drawRiverside(graphics, location, x, y) {
    diamond(graphics, x, y + 22, 152, 62, 0x839d70);
    graphics.fillStyle(0x6799a1, 1);
    graphics.fillPoints([
      new Phaser.Math.Vector2(x - 66, y + 13),
      new Phaser.Math.Vector2(x - 18, y - 2),
      new Phaser.Math.Vector2(x + 62, y + 23),
      new Phaser.Math.Vector2(x + 39, y + 39),
      new Phaser.Math.Vector2(x - 37, y + 27),
    ], true);
    graphics.lineStyle(2, 0xa8d0c4, 0.8);
    graphics.beginPath();
    graphics.moveTo(x - 42, y + 14);
    graphics.lineTo(x - 10, y + 8);
    graphics.lineTo(x + 25, y + 20);
    graphics.strokePath();
    graphics.fillStyle(0xd7d0b1, 1);
    graphics.fillEllipse(x - 53, y + 35, 18, 8);
    graphics.fillEllipse(x + 51, y + 36, 16, 7);
    graphics.lineStyle(2, 0x55774e, 1);
    [[-60, 12], [58, 4]].forEach(([dx, dy]) => {
      graphics.beginPath();
      graphics.moveTo(x + dx, y + dy + 17);
      graphics.lineTo(x + dx - 3, y + dy);
      graphics.moveTo(x + dx, y + dy + 17);
      graphics.lineTo(x + dx + 5, y + dy + 3);
      graphics.strokePath();
    });
    graphics.lineStyle(2, 0x654e37, 1);
    graphics.beginPath();
    graphics.moveTo(x + 25, y + 3);
    graphics.lineTo(x + 42, y - 25);
    graphics.lineTo(x + 52, y - 21);
    graphics.strokePath();
    graphics.lineStyle(1, 0x654e37, 0.9);
    graphics.beginPath();
    graphics.moveTo(x + 42, y - 25);
    graphics.lineTo(x + 51, y + 13);
    graphics.strokePath();
    graphics.fillStyle(0xd57854, 1);
    graphics.fillCircle(x + 51, y + 15, 3);
    graphics.lineStyle(1, 0xc3e0d4, 0.8);
    graphics.strokeEllipse(x + 52, y + 20, 17, 5);
    this.add.text(x, y + 60, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
  }

  drawChurch(graphics, location, x, y) {
    graphics.fillStyle(0x807d67, 0.4);
    graphics.fillEllipse(x, y + 36, 116, 22);
    graphics.fillStyle(0xdbcda9, 1);
    graphics.fillRect(x - 42, y - 22, 84, 58);
    graphics.fillStyle(0x8c5847, 1);
    graphics.fillPoints([
      new Phaser.Math.Vector2(x - 50, y - 20),
      new Phaser.Math.Vector2(x - 27, y - 41),
      new Phaser.Math.Vector2(x + 49, y - 41),
      new Phaser.Math.Vector2(x + 28, y - 20),
    ], true);
    graphics.fillStyle(0xc8b48d, 1);
    graphics.fillRect(x - 18, y - 58, 34, 36);
    graphics.fillStyle(0x8c5847, 1);
    graphics.fillPoints([
      new Phaser.Math.Vector2(x - 23, y - 58),
      new Phaser.Math.Vector2(x, y - 77),
      new Phaser.Math.Vector2(x + 21, y - 58),
    ], true);
    graphics.fillStyle(0x554b3b, 1);
    graphics.fillRect(x - 5, y + 8, 12, 28);
    graphics.fillStyle(0xf0dfb0, 1);
    graphics.fillCircle(x, y - 50, 5);
    graphics.fillStyle(0xe9dfc4, 1);
    graphics.fillRect(x - 2, y - 77, 4, 15);
    graphics.fillRect(x - 8, y - 72, 16, 4);
    this.add.text(x, y + 58, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
  }

  drawResidentialArea(graphics, location, x, y) {
    const homes = [
      { x: x - 42, y: y + 5, color: 0xc8976c, roof: 0x8d5544 },
      { x, y: y - 3, color: 0xd5a45e, roof: 0x986247 },
      { x: x + 42, y: y + 5, color: 0xc4815a, roof: 0x76513e },
    ];
    homes.forEach((home) => {
      graphics.fillStyle(0x777d5d, 0.4);
      graphics.fillEllipse(home.x, home.y + 20, 42, 10);
      graphics.fillStyle(home.color, 1);
      graphics.fillRect(home.x - 16, home.y - 5, 32, 25);
      graphics.fillStyle(home.roof, 1);
      graphics.fillPoints([
        new Phaser.Math.Vector2(home.x - 21, home.y - 5),
        new Phaser.Math.Vector2(home.x, home.y - 22),
        new Phaser.Math.Vector2(home.x + 21, home.y - 5),
      ], true);
      graphics.fillStyle(0x544538, 1);
      graphics.fillRect(home.x - 3, home.y + 7, 7, 13);
      graphics.fillStyle(0xdce9d3, 1);
      graphics.fillRect(home.x + 7, home.y + 1, 6, 6);
    });
    this.add.text(x, y + 48, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
  }

  drawInternetCafe(graphics, location, x, y) {
    graphics.fillStyle(0x718365, 0.45);
    diamond(graphics, x, y + 28, 132, 38, 0x718365, 0.55);
    graphics.fillStyle(0x5e7d86, 1);
    graphics.fillRect(x - 46, y - 24, 92, 63);
    graphics.fillStyle(0x473f37, 1);
    graphics.fillPoints([
      new Phaser.Math.Vector2(x - 53, y - 24),
      new Phaser.Math.Vector2(x - 31, y - 43),
      new Phaser.Math.Vector2(x + 53, y - 43),
      new Phaser.Math.Vector2(x + 46, y - 24),
    ], true);
    graphics.fillStyle(0xf0d67e, 1);
    graphics.fillRect(x - 32, y - 37, 64, 11);
    this.add.text(x, y - 36, "NET CAFE", {
      fontFamily: "monospace", fontSize: "7px", color: "#3d493c",
    }).setOrigin(0.5).setDepth(y + 1);
    [-25, 4, 25].forEach((dx) => {
      graphics.fillStyle(0x334a54, 1);
      graphics.fillRect(x + dx - 7, y - 4, 14, 14);
      graphics.fillStyle(0x8fc0bf, 1);
      graphics.fillRect(x + dx - 5, y - 2, 10, 8);
      graphics.fillStyle(0x493f35, 1);
      graphics.fillRect(x + dx - 2, y + 10, 4, 5);
    });
    graphics.fillStyle(0x544538, 1);
    graphics.fillRect(x - 4, y + 17, 9, 22);
    this.add.text(x, y + 58, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
  }

  drawBoardingHouse(graphics, location, x, y) {
    diamond(graphics, x, y + 33, 134, 38, 0x718365, 0.5);
    graphics.fillStyle(0x9b7863, 1);
    graphics.fillRect(x - 46, y - 28, 92, 73);
    graphics.fillStyle(0x5d493f, 1);
    graphics.fillPoints([
      new Phaser.Math.Vector2(x - 53, y - 28),
      new Phaser.Math.Vector2(x - 34, y - 48),
      new Phaser.Math.Vector2(x + 52, y - 48),
      new Phaser.Math.Vector2(x + 46, y - 28),
    ], true);
    graphics.fillStyle(0xeee0bf, 1);
    graphics.fillRect(x - 36, y - 20, 18, 16);
    graphics.fillRect(x + 18, y - 20, 18, 16);
    graphics.fillRect(x - 36, y + 1, 18, 15);
    graphics.fillRect(x + 18, y + 1, 18, 15);
    graphics.lineStyle(2, 0x514638, 1);
    graphics.beginPath();
    graphics.moveTo(x - 40, y - 2);
    graphics.lineTo(x + 40, y - 2);
    graphics.moveTo(x - 40, y + 5);
    graphics.lineTo(x + 40, y + 5);
    [-32, -15, 15, 32].forEach((dx) => {
      graphics.beginPath();
      graphics.moveTo(x + dx, y - 2);
      graphics.lineTo(x + dx, y + 7);
      graphics.strokePath();
    });
    graphics.fillStyle(0x554538, 1);
    graphics.fillRect(x - 5, y + 23, 12, 22);
    graphics.fillStyle(0xf0d67e, 1);
    graphics.fillRect(x - 30, y - 45, 60, 9);
    this.add.text(x, y - 44, "ROOMS", {
      fontFamily: "monospace", fontSize: "7px", color: "#514638",
    }).setOrigin(0.5).setDepth(y + 1);
    this.add.text(x, y + 58, location.name, this.labelStyle()).setOrigin(0.5).setDepth(50);
  }

  labelStyle() {
    return {
      fontFamily: "monospace",
      fontSize: "9px",
      color: "#29372c",
      backgroundColor: "#f2ecd7",
      padding: { x: 5, y: 3 },
    };
  }

  drawResident(resident) {
    const place = locationPosition(resident.usual_location_id);
    const residentsAtPlace = residents.filter((person) =>
      person.usual_location_id === resident.usual_location_id);
    const indexAtPlace = residentsAtPlace.findIndex((person) => person.id === resident.id);
    const [dx, dy] = residentOffset(indexAtPlace, residentsAtPlace.length);
    const npc = this.add.container(place.x + dx, place.y + dy).setDepth(place.y + 35);
    npc.add([
      this.add.ellipse(0, 14, 25, 9, 0x354735, 0.28),
      this.add.rectangle(0, 1, 18, 20, RESIDENT_COLORS[(resident.id - 1) % RESIDENT_COLORS.length])
        .setStrokeStyle(1, 0x4d483b),
      this.add.circle(0, -14, 9, 0xf0c89d).setStrokeStyle(1, 0x634d3b),
      this.add.rectangle(0, -22, 16, 4, resident.id === 3 ? 0x6b5442 : 0x4e4336),
    ]);
    npc.setSize(33, 47);
    const tooltip = this.add.text(0, -42, `${resident.name} · ${resident.occupation}`, {
      fontFamily: "monospace",
      fontSize: "9px",
      color: "#f5f0dc",
      backgroundColor: "#354b3c",
      padding: { x: 6, y: 4 },
    }).setOrigin(0.5).setVisible(false).setDepth(60);
    const shelterMarker = this.add.circle(14, -27, 4, 0x78a9ad)
      .setStrokeStyle(1, 0x364b47)
      .setVisible(false);
    npc.add(shelterMarker);
    this.residentTooltips.push(tooltip);
    this.residentSprites.push({
      resident,
      npc,
      tooltip,
      shelterMarker,
      locationId: resident.usual_location_id,
    });
  }

  updateWorld(state) {
    if (!this.ambientOverlay || !this.worldLabel) return;
    this.worldMinutes = state.minutes;
    this.worldState = state;
    const weather = getWeatherById(state.weather) ?? getWeatherAt(state.day, state.minutes);
    this.worldLabel.setText(`PUROK SAN ISIDRO  ·  ${getWorldPeriodLabel(state.minutes).toUpperCase()}  ·  ${weather.displayName.toUpperCase()}`);
    this.updateAmbientLighting(getWorldPeriod(state.minutes), weather.id);
    this.nightLightOverlay.setVisible(getWorldPeriod(state.minutes) === "night");
    this.updateWeatherVisuals(weather.id);
    this.updateSafetyVisuals(state);
    this.updateEventVisuals(state);

    const residentsByLocation = new Map();
    const presenceByResident = new Map();
    residents.forEach((resident) => {
      const presence = getResidentWorldStatus(resident.id, state.minutes, state);
      presenceByResident.set(resident.id, presence);
      const group = residentsByLocation.get(presence.locationId) ?? [];
      group.push(resident);
      residentsByLocation.set(presence.locationId, group);
    });
    this.residentSprites.forEach((sprite) => {
      const { resident, npc, tooltip, shelterMarker } = sprite;
      const presence = presenceByResident.get(resident.id);
      const place = locationPosition(presence.locationId);
      const residentsAtPlace = residentsByLocation.get(presence.locationId);
      const indexAtPlace = residentsAtPlace.findIndex((person) => person.id === resident.id);
      const [dx, dy] = residentOffset(indexAtPlace, residentsAtPlace.length);
      const target = { x: place.x + dx, y: place.y + dy };
      npc.setData("locationId", presence.locationId);
      if (sprite.locationId !== presence.locationId) {
        this.tweens.killTweensOf(npc);
        const urgentShelter = presence.environmentalState === "SHELTERING" &&
          (state.weather === "STORMY" || presence.activity.includes("encounter"));
        if (urgentShelter || !hasResidentRoute(sprite.locationId, presence.locationId)) {
          npc.setPosition(target.x, target.y);
        } else {
          this.tweens.add({
            targets: npc,
            ...target,
            duration: 480,
            ease: "Sine.easeInOut",
          });
        }
        sprite.locationId = presence.locationId;
      } else if (!this.tweens.isTweening(npc)) {
        npc.setPosition(target.x, target.y);
      }
      npc.setDepth(place.y + 35);
      shelterMarker.setVisible(presence.isSheltering);
      shelterMarker.setFillStyle(
        presence.activity.includes("encounter") ? 0xc07d61 : 0x78a9ad,
      );
      tooltip.setText(`${resident.name} · ${presence.environmentalState}`);
      tooltip.setVisible(false);
    });
  }

  updateSafetyVisuals(state) {
    if (!this.player || !this.safetyIndicatorText) return;
    const isHiding = state.safety.isHiding;
    const encounter = state.safety.activeEncounter;
    this.player.setScale(1, isHiding ? 0.72 : 1);
    this.player.setAlpha(isHiding ? 0.68 : 1);
    this.safetyIndicatorText
      .setText(isHiding
        ? encounter ? "HIDDEN · ALERT" : "HIDDEN"
        : encounter
          ? `! ${NIGHT_ENCOUNTERS.find((entry) => entry.type === encounter.type)?.title ?? "NEARBY"}`
          : "")
      .setColor(isHiding ? "#d9e3ca" : "#f7d29a")
      .setVisible(isHiding || Boolean(encounter));
    this.positionSafetyIndicator();
  }

  updateEventVisuals(state) {
    const activeEvents = getActiveCommunityEvents(state);
    const activeEventIds = new Set(activeEvents.map((event) => event.id));
    activeEvents.forEach((event) => {
      const place = locationPosition(event.locationId);
      let marker = this.eventMarkers.get(event.id);
      if (!marker) {
        marker = this.add.text(place.x, place.y - 48, "", {
          fontFamily: "monospace",
          fontSize: "7px",
          color: "#f4f0dd",
          backgroundColor: "#3d6046",
          padding: { x: 5, y: 3 },
        }).setOrigin(0.5).setDepth(place.y + 45);
        this.eventMarkers.set(event.id, marker);
      }
      marker
        .setText(`EVENT · ${event.name.toUpperCase()}`)
        .setPosition(place.x, place.y - 48)
        .setVisible(true);
    });
    this.eventMarkers.forEach((marker, eventId) => {
      if (!activeEventIds.has(eventId)) marker.setVisible(false);
    });
  }

  positionSafetyIndicator() {
    if (!this.safetyIndicatorText || !this.player) return;
    this.safetyIndicatorText.setPosition(this.player.x, this.player.y - 44);
  }

  updateAmbientLighting(period, weatherId) {
    const lighting = {
      morning: { color: 0xf2e5ad, alpha: 0.025 },
      afternoon: { color: 0xf2e5ad, alpha: 0 },
      evening: { color: 0xf2a257, alpha: 0.12 },
      night: { color: 0x182b50, alpha: 0.34 },
    }[period];
    const weatherTint = weatherId === "STORMY" ? 0x263552 : 0x556b78;
    const weatherAlpha = weatherId === "STORMY"
      ? 0.14
      : weatherId === "RAINY"
        ? 0.09
        : weatherId === "CLOUDY"
          ? 0.045
          : 0;
    this.ambientOverlay.setFillStyle(
      weatherAlpha ? weatherTint : lighting.color,
      Math.min(0.5, lighting.alpha + weatherAlpha),
    );
  }

  updateResidentHover(pointer) {
    const target = this.residentSprites.find(({ resident, npc }) =>
      getResidentWorldStatus(
        resident.id,
        this.worldMinutes ?? 480,
        this.worldState ?? {},
      ).locationId === this.playerLocationId &&
      npc.getBounds().contains(pointer.worldX, pointer.worldY));
    this.residentTooltips.forEach((tooltip) => tooltip.setVisible(false));
    if (target) target.tooltip.setPosition(target.npc.x, target.npc.y - 42).setVisible(true);
  }

  hideResidentTooltips() {
    this.residentTooltips.forEach((tooltip) => tooltip.setVisible(false));
  }

  movePlayer(locationId, animate = true) {
    const destination = locationPosition(locationId);
    if (!destination || !this.player) return;
    this.playerLocationId = locationId;
    this.hideResidentTooltips();
    const config = {
      targets: this.player,
      x: destination.x,
      y: destination.y + 54,
      duration: animate ? 550 : 0,
      ease: "Sine.easeInOut",
      onUpdate: () => this.positionSafetyIndicator(),
      onComplete: () => this.positionSafetyIndicator(),
    };
    if (animate) this.tweens.add(config);
    else {
      this.player.setPosition(config.x, config.y);
    }
  }
}

export function createWorldGame(parent) {
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    width: 800,
    height: 550,
    backgroundColor: "#9eb889",
    scene: [WorldScene],
    scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
    render: { antialias: false, pixelArt: true },
  });
  return game;
}
