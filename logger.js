const axios = require('axios');

const BASE_URL = 'http://4.224.186.213/evaluation-service';

const CREDENTIALS = {
  email: 'naveenkumartm.23csd@kongu.edu',
  name: 'naveenkumar t m',
  rollNo: '23cdr107',
  accessCode: 'RyZBcy',
  clientID: '29cdaee1-a9cc-476b-8b46-253274228d78',
  clientSecret: 'eJFnVBWUXKJznUvx'
};

let cachedToken = null;
let tokenExpiry = 0;

async function getToken() {
  if (cachedToken && Date.now() < tokenExpiry) return cachedToken;
  const res = await axios.post(`${BASE_URL}/auth`, CREDENTIALS);
  cachedToken = res.data.access_token;
  tokenExpiry = Date.now() + 14 * 60 * 1000;
  return cachedToken;
}

async function Log(stack, level, pkg, message) {
  try {
    const token = await getToken();
    const res = await axios.post(`${BASE_URL}/logs`, {
      stack, level, package: pkg, message
    }, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    return res.data;
  } catch (err) {
    return null;
  }
}

module.exports = { Log, getToken, BASE_URL };
