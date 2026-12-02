import React from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ProductsProvider } from "./context/ProductsContext";
import { PageContentProvider } from "./context/PageContentContext";
import { CartProvider } from "./context/CartContext";
import { AuthProvider } from "./context/AuthContext";
import { CurrencyProvider } from "./context/CurrencyContext";
import "./styles/global.css";

/* The app's starting point. Each provider loads one piece of shared state
   once and hands it to every page inside it: the signed-in user (Auth), the
   catalogue (Products), the editable page text (PageContent), the cart, and
   the display currency. They don't depend on each other, so their order
   doesn't matter; they only need to wrap <App />. */

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ProductsProvider>
          <PageContentProvider>
            <CartProvider>
              <CurrencyProvider>
                <App />
              </CurrencyProvider>
            </CartProvider>
          </PageContentProvider>
        </ProductsProvider>
      </AuthProvider>
    </BrowserRouter>
  </React.StrictMode>
);
