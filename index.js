import express from "express";
import cors from "cors";
import path from "path";
import { fileURLToPath } from "url";
import { processData } from "./helper/processor.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const myData = {
    "user_id": "nishitagarg_03112005",
    "email_id": "nishita0588.be23@chitkara.edu.in",
    "college_roll_number": "2310990588"
};

app.use((req, res, next) => {
    console.log(`Incoming request: ${req.method} - ${req.url} - ${req.body ? JSON.stringify(req.body) : "No body"}`);
    next();
});

app.post("/bfhl", (req, res) => {
    const { data } = req.body || {};
    const result = processData(data);
    res.status(200).json({ ...myData, ...result });
});

app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});

export default app;
