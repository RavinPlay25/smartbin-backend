import mongoose from "mongoose";
mongoose.set("debug", true);

const connectDB = async () => {
  try {
    mongoose.connection.on("error", (err) => {
      console.error("MongoDB error:", err);
    });

    mongoose.connection.once("open", async () => {
      console.log("MongoDB connection verified");

      try {
        const collections = await mongoose.connection.db.listCollections().toArray();

        console.log("Connected DB:", mongoose.connection.name);
        console.log("DEBUG ACTIVE DB:", mongoose.connection.name);
        console.log("DEBUG ACTIVE COLLECTIONS:", collections.map((c) => c.name));
      } catch (err) {
        console.error("Error reading DB:", err);
      }
    });

    const options = {};
    if (process.env.MONGO_DB_NAME) {
      options.dbName = process.env.MONGO_DB_NAME;
    }

    await mongoose.connect(process.env.MONGO_URI, options);
    console.log("MongoDB connected successfully.");
  } catch (error) {
    console.error("MongoDB connection failed:", error.message);
    process.exit(1);
  }
};

export default connectDB;
