
import { useState } from "react";
import { Link } from "react-router-dom";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

const theme = localStorage.getItem("nova-theme") || "light";
  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await fetch("http://127.0.0.1:8000/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.detail || "Login failed");
      }

      localStorage.setItem("nova_token", data.access_token);
      localStorage.setItem("nova_user", JSON.stringify(data.user));

      window.location.href = "/";
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="nova-app auth-shell" data-theme={theme}>
      <div className="auth-container">
        <div className="auth-brand">
          <span className="auth-brand-icon">✦</span>
          <span>NOVA AI</span>
        </div>

        <form className="auth-card" onSubmit={handleLogin}>
          <div className="auth-heading">
  
            <p>Sign in to continue your conversations.</p>
          </div>

          <div className="auth-field">
            <label>Email address</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              autoComplete="email"
              required
            />
          </div>

          <div className="auth-field">
            <label>Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              autoComplete="current-password"
              required
            />
          </div>

          {error && <div className="auth-error">{error}</div>}

          <button type="submit" disabled={loading}>
            {loading ? "Signing in..." : "Sign in to NOVA"}
          </button>

          <div className="auth-footer">
            Don't have an account? <Link to="/signup">Create an account</Link>
          </div>
        </form>

        <p className="auth-bottom-note">
          Your intelligent assistant, always ready to help.
        </p>
        
      </div>
    </div>
    
  );
}

export default Login;
