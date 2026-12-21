if (window.location.protocol === "file:") {
  const notice = document.getElementById("file-protocol-notice");
  if (notice) notice.hidden = false;
}
