import socket
import keyboard
import time

HOST = "192.168.8.10"   # the IP shown in the monitor
PORT = 5000

s = socket.create_connection((HOST, PORT), timeout=5)
s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)

print("Arrow keys control the car. Press ESC to exit.")

try:
    while True:
        if keyboard.is_pressed("esc"):
            break

        if keyboard.is_pressed("up"):
            command = "F"
        elif keyboard.is_pressed("down"):
            command = "B"
        elif keyboard.is_pressed("left"):
            command = "L"
        elif keyboard.is_pressed("right"):
            command = "R"
        else:
            command = "S"

        s.sendall(command.encode())
        time.sleep(0.1)
finally:
    try:
        s.sendall(b"S")
    except OSError:
        pass
    s.close()
