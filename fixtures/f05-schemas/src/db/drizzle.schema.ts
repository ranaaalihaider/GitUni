import { pgTable, text, uuid } from "drizzle-orm/pg-core";
export const projects = pgTable("projects", {
  id: uuid("id").primaryKey(),
  title: text("title").notNull(),
});
export const tasks = pgTable("tasks", {
  id: uuid("id").primaryKey(),
  projectId: uuid("project_id").references(() => projects.id),
});
