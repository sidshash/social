require("dotenv").config();
const express = require("express");
const app = express();
const jwt = require("jsonwebtoken");
const MySQL = require("./mysql");
const mysql = new MySQL();

app.use(require("cookie-parser")());

const authenticateToken = (req, res, next) => {
  // Get the token specifically from the "token" cookie
  const token = req.cookies.token;

  if (!token) {
    return res.status(401).json({ error: "Access denied. No token provided." });
  }

  try {
    // Verify using your secret
    const verified = jwt.verify(token, process.env.JWT_SECRET);
    req.user = verified;
    next();
  } catch (err) {
    res.status(403).json({ error: "Invalid or expired token" });
  }
};

app.use(express.json());
(async () => {
  await mysql.connect();
  await mysql.setupTables();

  app.post("/api/register", async (req, res) => {
    const { username, password, bio } = req.body;
    try {
      const [result] = await mysql.connection.query(
        "INSERT INTO users (username, password, bio) VALUES (?, ?, ?)",
        [username, password, bio],
      );
      res.json({ id: result.insertId, username, bio });
    } catch (error) {
      console.error("Error registering user:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.post("/api/login", async (req, res) => {
    const { username, password } = req.body;

    try {
      const [rows] = await mysql.query(
        "SELECT * FROM users WHERE username = ?",
        [username],
      );

      if (rows.length === 0) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const user = rows[0];
      const isMatch = password === user.password;

      if (!isMatch) {
        return res.status(401).json({ error: "Invalid credentials" });
      }

      const token = jwt.sign(
        { id: user.id, username: user.username },
        process.env.JWT_SECRET,
        { expiresIn: "1h" },
      );

      res
        .cookie("token", token, {
          maxAge: 3600000, // 1 hour in milliseconds
        })
        .json({ message: "Login successful" });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.get("/api/auth/me", authenticateToken, (req, res) => {
    try {
      // req.user contains the { id, username } we signed in the JWT
      res.json({
        authenticated: true,
        user: req.user,
      });
    } catch (err) {
      res.status(500).json({ error: "Internal server error" });
    }
  });

  app.get("/api/profile", authenticateToken, async (req, res) => {
    try {
      const [rows] = await mysql.query(
        "SELECT id, username, bio FROM users WHERE id = ?",
        [req.user.id],
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: "User not found" });
      }
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.get("/api/posts", authenticateToken, async (req, res) => {
    const { author, type } = req.query;
    const currentUserId = req.user.id;
    try {
      let query = "";
      let queryParams = [];
      if (type === "feed") {
        query = `
          SELECT p.id, p.content, p.created_at, u.username,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_user
          FROM posts p
          JOIN users u ON p.user_id = u.id
          WHERE p.user_id IN (
            SELECT user_id FROM followers WHERE follower_id = ?
          ) OR p.user_id = ?
          ORDER BY p.created_at DESC
        `;
        queryParams = [currentUserId, currentUserId, currentUserId];
      } else if (author) {
        query = `
          SELECT p.id, p.content, p.created_at, u.username,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_user
          FROM posts p
          JOIN users u ON p.user_id = u.id
          WHERE u.username = ?
          ORDER BY p.created_at DESC
        `;
        queryParams = [currentUserId, author];
      } else {
        query = `
          SELECT p.id, p.content, p.created_at, u.username,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
            (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
            (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_user
          FROM posts p
          JOIN users u ON p.user_id = u.id
          ORDER BY p.created_at DESC
        `;
        queryParams = [currentUserId];
      }
      const [rows] = await mysql.query(query, queryParams);
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: err });
    }
  });

  app.get("/api/posts/:id", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    try {
      const [rows] = await mysql.query(
        `SELECT p.id, p.content, p.created_at, u.username,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
          (SELECT COUNT(*) FROM comments c WHERE c.post_id = p.id) AS comment_count,
          (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id AND l.user_id = ?) AS liked_by_user
         FROM posts p
         JOIN users u ON p.user_id = u.id
         WHERE p.id = ?`,
        [req.user.id, postId],
      );
      if (rows.length === 0) {
        return res.status(404).json({ error: "Post not found" });
      }
      res.json(rows[0]);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/posts", authenticateToken, async (req, res) => {
    const { content } = req.body;
    try {
      const [result] = await mysql.query(
        "INSERT INTO posts (user_id, content) VALUES (?, ?)",
        [req.user.id, content],
      );
      res.json({ id: result.insertId, user_id: req.user.id, content });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.delete("/api/posts/:id", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    try {
      const [result] = await mysql.query(
        "DELETE FROM posts WHERE id = ? AND user_id = ?",
        [postId, req.user.id],
      );
      if (result.affectedRows === 0) {
        return res
          .status(404)
          .json({ error: "Post not found or unauthorized" });
      }
      res.json({ message: "Post deleted successfully" });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.get("/api/posts/:id/comments", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    try {
      const [rows] = await mysql.query(
        `SELECT c.id, c.content, c.created_at, u.username
         FROM comments c
         JOIN users u ON c.user_id = u.id
         WHERE c.post_id = ?`,
        [postId],
      );
      res.json(rows);
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/posts/:id/comments", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    const { content } = req.body;
    try {
      const [result] = await mysql.query(
        "INSERT INTO comments (user_id, post_id, content) VALUES (?, ?, ?)",
        [req.user.id, postId, content],
      );
      res.json({
        id: result.insertId,
        user_id: req.user.id,
        post_id: postId,
        content,
      });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.delete("/api/comments/:id", authenticateToken, async (req, res) => {
    const commentId = req.params.id;
    try {
      const [result] = await mysql.query(
        "DELETE FROM comments WHERE id = ? AND user_id = ?",
        [commentId, req.user.id],
      );
      if (result.affectedRows === 0) {
        return res
          .status(404)
          .json({ error: "Comment not found or unauthorized" });
      }
      res.json({ message: "Comment deleted successfully" });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.post("/api/posts/:id/like", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    try {
      await mysql.query(
        "INSERT INTO likes (user_id, post_id) VALUES (?, ?)",
        [req.user.id, postId],
      );
      res.json({ message: "Post liked successfully" });
    } catch (err) {
      if (err.code === "ER_DUP_ENTRY") {
        return res.status(400).json({ error: "You have already liked this post" });
      }
      res.status(500).json({ error: "Server error" });
    }
  });

  app.delete("/api/posts/:id/like", authenticateToken, async (req, res) => {
    const postId = req.params.id;
    try {
      const [result] = await mysql.query(
        "DELETE FROM likes WHERE user_id = ? AND post_id = ?",
        [req.user.id, postId],
      );
      if (result.affectedRows === 0) {
        return res.status(404).json({ error: "Like not found" });
      }
      res.json({ message: "Post unliked successfully" });
    } catch (err) {
      res.status(500).json({ error: "Server error" });
    }
  });

  app.listen(3000, async () => {
    console.log("server started on port 3000");
  });
})();
