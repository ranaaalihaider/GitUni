declare const sequelize: { define: (n: string, s: object) => void };
declare const mongoose: { model: (n: string, s: object) => void };
sequelize.define("AuditLog", {});
mongoose.model("SessionDoc", {});
