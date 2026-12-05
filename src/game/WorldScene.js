import Phaser from "phaser";
import { connections, locations, residents } from "../database/worldData.js";

function locationPosition(locationId) {
  const location = locations.find((entry) => entry.id === locationId);
  return location ? { x: location.x * 800, y: location.y * 550 } : null;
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
    for (let row = 0; row < 7; row += 1) {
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

    this.add.text(18, 18, "PUROK SAN ISIDRO  ·  SUNNY", {
      fontFamily: "monospace",
      fontSize: "11px",
      color: "#f4f0dd",
      backgroundColor: "#3d6046",
      padding: { x: 9, y: 6 },
    }).setDepth(30);
    this.add.text(400, 525, "ISOMETRIC WORLD  /  SQL COMMANDS CONTROL YOUR JOURNEY", {
      fontFamily: "monospace",
      fontSize: "10px",
      color: "#4b6149",
    }).setOrigin(0.5).setDepth(30);
    this.game.events.emit("barangay-ready", this);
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
    [[62, 265], [255, 115], [442, 300], [767, 175], [725, 418], [235, 410], [570, 92]].forEach(([x, y], index) => {
      decor.fillStyle(0x705238, 1);
      decor.fillRect(x - 4, y, 8, 24);
      decor.fillStyle(index % 2 ? 0x587e54 : 0x4f7650, 1);
      decor.fillCircle(x, y - 6, 18);
      decor.fillCircle(x - 12, y + 1, 11);
      decor.fillCircle(x + 12, y + 1, 11);
      decor.fillStyle(0x9bbd78, 0.7);
      decor.fillCircle(x - 5, y - 13, 5);
    });
    [[390, 402], [625, 115], [90, 370], [750, 370]].forEach(([x, y]) => {
      decor.fillStyle(0x6d7557, 1);
      decor.fillEllipse(x, y, 30, 11);
      decor.fillStyle(0xe4d8b8, 1);
      decor.fillEllipse(x, y - 7, 28, 10);
    });
  }

  drawPlace(location) {
    const { x, y } = locationPosition(location.id);
    const g = this.add.graphics().setDepth(y - 10);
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

  labelStyle() {
    return {
      fontFamily: "monospace",
      fontSize: "10px",
      color: "#29372c",
      backgroundColor: "#f2ecd7",
      padding: { x: 5, y: 3 },
    };
  }

  drawResident(resident) {
    const place = locationPosition(resident.location_id);
    const indexAtPlace = residents.filter((person) => person.location_id === resident.location_id)
      .findIndex((person) => person.id === resident.id);
    const offsets = [[-38, -28], [38, -25], [0, 8]];
    const [dx, dy] = offsets[indexAtPlace % offsets.length];
    const npc = this.add.container(place.x + dx, place.y + dy).setDepth(place.y + 35);
    npc.add([
      this.add.ellipse(0, 14, 25, 9, 0x354735, 0.28),
      this.add.rectangle(0, 1, 18, 20, [0x6a8c6b, 0xc67c55, 0x6b7895, 0xa8865d, 0x8a6b93, 0x5e9489][resident.id - 1])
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
    this.residentTooltips.push(tooltip);
    this.residentSprites.push({ resident, npc, tooltip });
  }

  updateResidentHover(pointer) {
    const target = this.residentSprites.find(({ resident, npc }) =>
      resident.location_id === this.playerLocationId &&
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
