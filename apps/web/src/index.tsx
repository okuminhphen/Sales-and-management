import React from "react";
import ReactDOM from "react-dom/client";
import "@fontsource/be-vietnam-pro/latin-400.css";
import "@fontsource/be-vietnam-pro/latin-ext-400.css";
import "@fontsource/be-vietnam-pro/vietnamese-400.css";
import "@fontsource/be-vietnam-pro/latin-500.css";
import "@fontsource/be-vietnam-pro/latin-ext-500.css";
import "@fontsource/be-vietnam-pro/vietnamese-500.css";
import "@fontsource/be-vietnam-pro/latin-600.css";
import "@fontsource/be-vietnam-pro/latin-ext-600.css";
import "@fontsource/be-vietnam-pro/vietnamese-600.css";
import "@fontsource/be-vietnam-pro/latin-700.css";
import "@fontsource/be-vietnam-pro/latin-ext-700.css";
import "@fontsource/be-vietnam-pro/vietnamese-700.css";
import "bootstrap/dist/css/bootstrap.min.css";
import App from "./App";
import { Provider } from "react-redux"; // 🔥 Import Provider từ react-redux
import store from "./store/store"; // 🔥 Import store của bạn
import { GoogleOAuthProviderBoundary } from "./providers/GoogleOAuthProviderBoundary";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Root element was not found");
const root = ReactDOM.createRoot(rootElement);
root.render(
  <React.StrictMode>
    <GoogleOAuthProviderBoundary>
      <Provider store={store}>
        <App />
      </Provider>
    </GoogleOAuthProviderBoundary>
  </React.StrictMode>
);
