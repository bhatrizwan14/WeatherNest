// Preset and additional destinations with a dedicated planning guide.
const destinations = [
    ["Srinagar","Jammu and Kashmir",34.0837,74.7973],
    ["Gulmarg","Jammu and Kashmir",34.0484,74.3805],
    ["Pahalgam","Jammu and Kashmir",34.0161,75.3149],
    ["New Delhi","Delhi",28.6139,77.209],
    ["Mumbai","Maharashtra",19.076,72.8777],
    ["Chennai","Tamil Nadu",13.0827,80.2707],
    ["Bengaluru","Karnataka",12.9716,77.5946],
    ["Kolkata","West Bengal",22.5726,88.3639]
].map(([name,region,latitude,longitude]) => ({name,region,latitude,longitude}));
