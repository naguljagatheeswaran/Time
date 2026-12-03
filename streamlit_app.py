import streamlit as st
import streamlit.components.v1 as components
from pathlib import Path

st.set_page_config(
    page_title="Countdown to January 20, 2027",
    page_icon="⏳",
    layout="wide",
    initial_sidebar_state="collapsed",
)

# Make the Streamlit container full-bleed sharp black with no middle scrollbar
st.markdown(
    """
    <style>
      html, body, .stApp {
        background-color: #000000 !important;
        margin: 0 !important;
        padding: 0 !important;
        overflow-x: hidden;
      }
      header[data-testid="stHeader"] {
        background: transparent !important;
        height: 0 !important;
      }
      .block-container {
        padding: 0 !important;
        margin: 0 !important;
        max-width: 100% !important;
        width: 100% !important;
      }
      iframe {
        width: 100% !important;
        min-height: 100vh !important;
        border: none !important;
        display: block !important;
      }
    </style>
    """,
    unsafe_allow_html=True,
)

base_dir = Path(__file__).parent
css = (base_dir / "styles.css").read_text(encoding="utf-8")
js = (base_dir / "app.js").read_text(encoding="utf-8")
html = (base_dir / "index.html").read_text(encoding="utf-8")

inlined_html = (
    html.replace('<link rel="stylesheet" href="styles.css" />', f"<style>{css}</style>")
    .replace('<script src="app.js"></script>', f"<script>{js}</script>")
)

components.html(inlined_html, height=920, scrolling=False)
