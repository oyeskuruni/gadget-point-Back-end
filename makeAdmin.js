// require("dotenv").config();
// const mongoose = require("mongoose");
// const User = require("./models/User");

// const email = process.argv[2];

// (async () => {
//   if (!email) {
//     console.log("Usage: node makeAdmin.js user@email.com");
//     process.exit(1);
//   }

//   const uri = `mongodb+srv://${process.env.DB_USER}:${process.env.DB_PASS}@cluster0.cdpfqv1.mongodb.net/productsDB?appName=Cluster0`;
//   await mongoose.connect(uri);

//   const user = await User.findOneAndUpdate(
//     { email: email.toLowerCase() },
//     { role: "admin" },
//     { new: true }
//   );

//   console.log(user ? `${user.email} ekhon admin` : "User pawa jayni");
//   await mongoose.disconnect();
// })();

// node makeAdmin.js tomar@email.com