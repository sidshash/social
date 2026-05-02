const mysql = require("mysql2/promise");

module.exports = class {
  constructor() {
    this.connection = null;
  }
  async connect() {
    try {
      this.connection = await mysql.createConnection({
        host: "localhost",
        user: "root",
        password: "sidshash",
      });
      console.log("connected to mysql");
      this.connection.query("create database if not exists social");
      this.connection.query("use social");
      console.log("database base connected");
    } catch (error) {
      console.log("error occured", error);
    }
  }
  async setupTables() {
    try {
      await this.connection.query(`
                CREATE TABLE IF NOT EXISTS users (
                    id INT AUTO_INCREMENT PRIMARY KEY,
                    username VARCHAR(50) UNIQUE NOT NULL,
                    password VARCHAR(255) NOT NULL,
                    bio TEXT,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )`);

      await this.connection.query(`
    CREATE TABLE IF NOT EXISTS followers (
        follower_id INT NOT NULL,
        followed_id INT NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (follower_id, followed_id),
        FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (followed_id) REFERENCES users(id) ON DELETE CASCADE,
        CHECK (follower_id <> followed_id)
    )`);
    
      await this.connection.query(`
            CREATE TABLE IF NOT EXISTS posts (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id INT NOT NULL,
                content VARCHAR(280) NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
    `);

      await this.connection.query(`
        CREATE TABLE IF NOT EXISTS likes (
            user_id INT NOT NULL,
            post_id INT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            PRIMARY KEY (user_id, post_id),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )
    `);

      await this.connection.query(`
        CREATE TABLE IF NOT EXISTS comments (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            post_id INT NOT NULL,
            content VARCHAR(280) NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
        )
    `);

      console.log("tables setup completed");
    } catch (e) {
      console.log("error occured", e);
    }
  }
  async query() {
    return this.connection.query(...arguments);
  }
};
