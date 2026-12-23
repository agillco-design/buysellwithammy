exports.handler = async () => {
  const key = "buysellwithammy-website-scans";
  await fetch(`https://countapi.mileshilliard.com/api/v1/hit/${key}`);

  return {
    statusCode: 302,
    headers: {
      Location: "https://buysellwithammy.netlify.app/",
      "Cache-Control": "no-store"
    }
  };
};
