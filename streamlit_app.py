import streamlit as st
import streamlit.components.v1 as components
from pathlib import Path

st.set_page_config(
    page_title="Countdown to January 20, 2027",
    page_icon="⏳",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Force dark, gloomy black background on the outer Streamlit frame
st.markdown(
    """
    <style>
      .stApp {
        background-color: #040406;
      }
      header[data-testid="stHeader"] {
        background: transparent;
      }
      .block-container {
        padding-top: 1rem;
        padding-bottom: 1rem;
        max-width: 980px;
      }
    </style>
    """,
    unsafe_allow_html=True,
)

base_dir = Path(__file__).parent
css = (base_dir / "styles.css").read_text(encoding="utf-8")
js = (base_dir / "app.js").read_text(encoding="utf-8")
html = (base_dir / "index.html").read_text(encoding="utf-8")

# Inline CSS and JS so it renders cleanly inside Streamlit's component iframe
inlined_html = (
    html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>{css}</style>")
    .replace('<script src="app.js"></script>', f"<script>{js}</script>")
)

components.html(inlined_html, height=760, scrolling=True)
