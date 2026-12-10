import { DataTypes, type QueryInterface } from "sequelize";

export async function up({ context: qi }: { context: QueryInterface }) {
  // Play every audio track mixed together instead of one at a time, like a clip's game sound and microphone
  await qi.addColumn("libraries", "playAllTracks", { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false });
  // `null` = use the library's setting
  await qi.addColumn("media_items", "playAllTracks", { type: DataTypes.BOOLEAN, allowNull: true, defaultValue: null });
}

export async function down({ context: qi }: { context: QueryInterface }) {
  await qi.removeColumn("media_items", "playAllTracks");
  await qi.removeColumn("libraries", "playAllTracks");
}
