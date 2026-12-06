# LearnifyX

LearnifyX is an intelligent, scalable learning management platform designed with a robust foundational architecture to support future AI, ML, NLP, and IoT integrations. The platform provides secure role-based access, interactive learning resources, dynamic quiz taking, and a rule-based recommendation engine.

## Core Architecture
*   **Frontend**: React 18, Vite, React Router v6, Tailwind CSS v4, Recharts (Data Visualization).
*   **Backend**: Node.js, Express, Express-Validator, JSON Web Tokens (JWT).
*   **Database**: MySQL 8+ with strict relational integrity (Cascade Deletions).
*   **Design Pattern**: Layered Architecture (Controllers -> Services -> Data Access), with swappable Service Interfaces.

## Features
*   **Role-Based Access Control**: Strict isolation between ADMIN and STUDENT contexts.
*   **Curriculum Hierarchy**: Subjects -> Topics -> Learning Resources & Quizzes.
*   **Analytics Dashboard**: Visual performance tracking, score aggregation, and active session monitoring via 
avigator.sendBeacon.
*   **Recommendation Engine**: A RuleBasedRecommendationService that calculates real-time topic weaknesses and surfaces BEGINNER/INTERMEDIATE/ADVANCED learning resources. Built on a swappable interface to allow future drop-in of a KNNRecommendationService.
*   **Accessibility**: Full Dark Mode support and global adherence to prefers-reduced-motion media queries.

## Setup Instructions

### 1. Database Configuration
Ensure MySQL is running on your local machine.
\\\ash
# Log into MySQL and create the database
mysql -u root -p
CREATE DATABASE learnifyx;
\\\

### 2. Backend Setup
\\\ash
cd backend
npm install

# Seed the database with the core curriculum
npm run seed

# Start the server (Runs on Port 5000)
npm start
\\\

### Forgot Password Email Setup
Add SMTP settings to `backend/.env` so registered users can receive their 6-digit reset code by email:

```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_email_app_password
MAIL_FROM="LearnifyX <your_email@gmail.com>"
```

For Gmail, create an app password and use it as `SMTP_PASS`; your normal Gmail password will not work.

### 3. Frontend Setup
\\\ash
cd frontend
npm install

# Start the development server (Runs on Port 5173)
npm run dev
\\\

### 4. Using the app from other devices on your Wi-Fi (phone, tablet, second laptop)
Both servers listen on every network interface. The backend prints its LAN address on startup
(`LAN: http://192.168.x.x:5000 (app for other devices: http://192.168.x.x:5173)`), and Vite prints a
`Network:` URL. Open that `:5173` URL on the other device. The frontend calls the API by relative
path (`/api`, `/socket.io`) through the Vite proxy, so the other device only needs to reach port 5173;
port 5000 is needed only if you call the API directly.

Windows Firewall blocks inbound connections by default. Add the rule once, from an **administrator**
PowerShell (the app never changes firewall settings itself):

```powershell
New-NetFirewallRule -DisplayName "LearnifyX dev (5173, 5000)" -Direction Inbound -Protocol TCP -LocalPort 5173,5000 -Action Allow -Profile Private
```

Keep your Wi-Fi network set to **Private** (Settings > Network & internet > Wi-Fi > your network). To
remove the rule later: `Remove-NetFirewallRule -DisplayName "LearnifyX dev (5173, 5000)"`.

Outside production, the backend's CORS check also accepts any `localhost` or private-range
(10.x, 172.16-31.x, 192.168.x) origin, in addition to `CORS_ORIGIN`.

## Seed Data Accounts
To log into the platform, use the following pre-seeded accounts:

**Admin Account**
*   Email: \dmin@learnifyx.com\
*   Password: \Admin@123\

**Student Account**
*   Email: \student@learnifyx.com\
*   Password: \Student@123\

## Extension Points for Literature Implementations
This base platform was explicitly architected to support future literature-survey extensions without requiring rewrites of the core application:
1.  **Machine Learning**: \RecommendationService\ is an interface. A Python/Flask microservice or TensorFlow.js adapter can be swapped in for ML-driven content delivery.
2.  **Adaptive Learning**: Quiz generation logic in \QuizService\ can be extended to dynamically alter subsequent question difficulty based on real-time answer correctness.
3.  **NLP**: \QuestionService\ can be integrated with NLP pipelines to auto-generate distractors (wrong options) from source text.
4.  **IoT Integration**: Session duration tracking (\AnalyticsService\) can be mapped to external hardware presence sensors.
