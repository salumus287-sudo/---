const { createClient } = require("@supabase/supabase-js");
const multer = require("multer");
const crypto = require("crypto");

const BUCKET = "wallpaper-dp";

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey =
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_ROLE_KEY;

const supabase = supabaseUrl && supabaseKey
  ? createClient(supabaseUrl, supabaseKey)
  : null;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    files: 10,
    fileSize: 12 * 1024 * 1024
  },
  fileFilter: (req, file, cb) => {
    const allowed = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif"
    ];

    if (allowed.includes(file.mimetype)) return cb(null, true);
    cb(new Error("Aina hii ya picha hairuhusiwi."));
  }
});

// Thibitisha login kwa kutumia session iliyopo ya DRACK HUB.
async function requireExistingAdmin(req, res, next) {
  try {
    const port = process.env.PORT || 3000;

    const response = await fetch(
      `http://127.0.0.1:${port}/api/admin/session`,
      {
        headers: { cookie: req.headers.cookie || "" }
      }
    );

    const result = await response.json();

    if (!result.authenticated) {
      return res.status(401).json({
        success: false,
        message: "Ingia kwanza kwenye DRACK HUB Admin."
      });
    }

    next();
  } catch (error) {
    return res.status(503).json({
      success: false,
      message: "Imeshindwa kuthibitisha admin."
    });
  }
}

function registerWallpaperDP(app) {

  // PUBLIC GALLERY
  app.get("/api/wallpaper-dp", async (req, res) => {
    if (!supabase) {
      return res.status(503).json({
        success: false,
        message: "Supabase haijasanidiwa."
      });
    }

    try {
      const { data, error } = await supabase.storage
        .from(BUCKET)
        .list("images", {
          limit: 1000,
          sortBy: { column: "created_at", order: "desc" }
        });

      if (error) throw error;

      const images = (data || [])
        .filter(file => file.name && !file.name.startsWith("."))
        .map(file => {
          const path = "images/" + file.name;
          const { data: publicData } = supabase.storage
            .from(BUCKET)
            .getPublicUrl(path);

          return {
            name: file.name,
            path,
            url: publicData.publicUrl
          };
        });

      res.json({ success: true, images });
    } catch (error) {
      console.error("WALLPAPER LIST:", error.message);
      res.status(500).json({
        success: false,
        message: "Imeshindwa kuonyesha picha."
      });
    }
  });

  // MULTIPLE IMAGE UPLOAD — ADMIN ONLY
  app.post(
    "/api/admin/wallpaper-dp/upload",
    requireExistingAdmin,
    upload.array("images", 10),
    async (req, res) => {
      if (!supabase) {
        return res.status(503).json({
          success: false,
          message: "Supabase haijasanidiwa."
        });
      }

      if (!req.files || !req.files.length) {
        return res.status(400).json({
          success: false,
          message: "Chagua picha kwanza."
        });
      }

      const uploaded = [];

      try {
        for (const file of req.files) {
          const ext = ({
            "image/jpeg": "jpg",
            "image/png": "png",
            "image/webp": "webp",
            "image/gif": "gif"
          })[file.mimetype];

          const filename =
            Date.now() + "-" + crypto.randomUUID() + "." + ext;

          const storagePath = "images/" + filename;

          const { error } = await supabase.storage
            .from(BUCKET)
            .upload(storagePath, file.buffer, {
              contentType: file.mimetype,
              cacheControl: "31536000",
              upsert: false
            });

          if (error) throw error;

          uploaded.push(filename);
        }

        res.status(201).json({
          success: true,
          count: uploaded.length,
          message: "Picha zimehifadhiwa.",
          uploaded
        });
      } catch (error) {
        console.error("WALLPAPER UPLOAD:", error.message);
        res.status(502).json({
          success: false,
          message: "Upload imeshindwa. Kagua Supabase na bucket."
        });
      }
    }
  );

  // DELETE ONE IMAGE — ADMIN ONLY
  app.delete(
    "/api/admin/wallpaper-dp",
    requireExistingAdmin,
    expressJson(),
    async (req, res) => {
      if (!supabase) {
        return res.status(503).json({
          success: false,
          message: "Supabase haijasanidiwa."
        });
      }

      const filename = String(req.body.filename || "");

      if (
        !/^[a-zA-Z0-9-]+\.(jpg|png|webp|gif)$/i.test(filename)
      ) {
        return res.status(400).json({
          success: false,
          message: "Jina la picha si sahihi."
        });
      }

      try {
        const { error } = await supabase.storage
          .from(BUCKET)
          .remove(["images/" + filename]);

        if (error) throw error;

        res.json({
          success: true,
          message: "Picha imefutwa."
        });
      } catch (error) {
        console.error("WALLPAPER DELETE:", error.message);
        res.status(500).json({
          success: false,
          message: "Imeshindwa kufuta picha."
        });
      }
    }
  );

  console.log(
    supabase
      ? "DRACK WALLPAPER DP: READY"
      : "DRACK WALLPAPER DP: WAITING FOR SUPABASE ENV"
  );
}

function expressJson() {
  return require("express").json();
}

module.exports = registerWallpaperDP;
