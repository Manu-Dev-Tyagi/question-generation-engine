import http.client
import json
import os
import socket
import threading
import time
import unittest
from http.server import ThreadingHTTPServer

from qge.local_api import Handler


@unittest.skipUnless(os.environ.get("QGE_RUN_LOCAL_HTTP_TESTS") == "1", "requires loopback binding")
class LocalHttpTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.server = ThreadingHTTPServer(("127.0.0.1", 8765), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.thread.join()

    def request(self, method, path, headers, body=None):
        connection = http.client.HTTPConnection("127.0.0.1", 8765, timeout=8)
        try:
            connection.request(method, path, body=body, headers=headers)
            response = connection.getresponse()
            return response.status, response.read()
        finally:
            connection.close()

    def test_health_and_untrusted_boundaries(self):
        valid = {"Origin": "http://localhost:3000", "Host": "localhost:8765"}
        status, body = self.request("GET", "/health", valid)
        self.assertEqual(status, 200)
        self.assertFalse(json.loads(body)["available"])
        for headers in ({"Origin": "http://evil.test", "Host": "localhost:8765"},
                        {"Origin": "http://localhost:3000", "Host": "evil.test:8765"},
                        {"Host": "localhost:8765"}):
            self.assertEqual(self.request("GET", "/health", headers)[0], 403)
        self.assertEqual(self.request("OPTIONS", "/suggest", valid)[0], 204)

    def test_oversized_and_transfer_encoded_requests_are_rejected(self):
        base = {"Origin": "http://localhost:3000", "Host": "localhost:8765", "Content-Type": "application/json"}
        self.assertEqual(self.request("POST", "/suggest", {**base, "Content-Length": "256001"}, b"")[0], 413)
        self.assertEqual(self.request("POST", "/suggest", {**base, "Transfer-Encoding": "chunked"}, b"{}")[0], 400)

    def test_incomplete_body_times_out(self):
        with socket.create_connection(("127.0.0.1", 8765), timeout=8) as connection:
            connection.settimeout(8)
            connection.sendall(b"POST /suggest HTTP/1.1\r\nHost: localhost:8765\r\nOrigin: http://localhost:3000\r\nContent-Type: application/json\r\nContent-Length: 100\r\n\r\n{")
            response = connection.recv(4096)
            self.assertIn(b"400", response)


if __name__ == "__main__":
    unittest.main()
